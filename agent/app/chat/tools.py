"""The agent's tools: how the model shows components and asks the end user.

Three kinds of tool:

- Tools that show a component, such as sources. They yield the component,
  which goes out in the stream, and return straight away.
- Tools that ask a question with options. They interrupt the agent with
  the component, and the invocation ends. The next user message resumes
  them: with a response to the component, or with text the end user typed.
- Tools that act for the end user, such as sending an email. The
  Confirmations hook interrupts before they run, with a confirmation.

A tool's yields are stream data for the API (see stream.py): a component,
or a status for its activity. Its last yield, or its return value, is what
the model reads.

Strands passes a tool's nested inputs, such as options, as dicts, so the
tools validate them into models.
"""

import uuid
from typing import Any, Literal

from pydantic import TypeAdapter
from strands import ToolContext, tool
from strands.hooks import BeforeToolCallEvent, HookProvider, HookRegistry

import components
from models import (
    ApiModel,
    CalloutData,
    ConfirmationData,
    ConfirmationResponseData,
    GuidingQuestionOption,
    MultipleSelectResponseData,
    Option,
    SingleSelectResponseData,
    Source,
    Status,
    Version,
)

INTERRUPT = "component"
"""The name of every interrupt that asks the end user something."""

# A component's id comes from the tool call that made it, so the tool makes
# the same component when it runs again to resume.
_IDS = uuid.UUID("7d1d4a8e-7a43-4c63-9a8a-2f3c2c1a6b55")


def component_id(tool_use_id: str) -> uuid.UUID:
    return uuid.uuid5(_IDS, tool_use_id)


class TypedAnswer(ApiModel):
    """Text the end user typed, given to a waiting question instead of a response."""

    text: str


_SINGLE_SELECT_ANSWER = TypeAdapter(SingleSelectResponseData | TypedAnswer)
_MULTIPLE_SELECT_ANSWER = TypeAdapter(MultipleSelectResponseData | TypedAnswer)
_CONFIRMATION_ANSWER = TypeAdapter(ConfirmationResponseData | TypedAnswer)
_SOURCES = TypeAdapter(list[Source])
_OPTIONS = TypeAdapter(list[Option])
_SUGGESTIONS = TypeAdapter(list[GuidingQuestionOption])


def _option_named(text: str, options: list[Option]) -> Option | None:
    """The option whose label the end user typed, as the mock API matches it."""
    words = text.strip().lower()
    return next((o for o in options if o.label.lower() == words), None)


def _chose(options: list[Option]) -> str:
    return "The end user chose: " + ", ".join(f"{o.label} (id {o.id})" for o in options) + "."


@tool
async def search_guidance(query: str):
    """Search guidance for pages that answer the end user's question.

    A stand-in for a real search: it always finds the same pages.
    """
    yield Status(text="Searching guidance")
    yield [
        {"title": "Statutory Sick Pay (SSP)", "url": "https://www.example.org/statutory-sick-pay"},
        {"title": "Taking sick leave", "url": "https://www.example.org/taking-sick-leave"},
    ]


@tool
async def show_sources(sources: list[Source]):
    """Show the pages an answer came from, after the answer."""
    yield components.sources(_SOURCES.validate_python(sources))
    yield "Shown."


@tool
async def show_callout(variant: Literal["important", "warning"], content: str, title: str | None = None):
    """Set apart something the end user mustn't miss.

    Args:
        variant: important, or warning for something that could cost them.
        content: What they need to know.
        title: A short heading.
    """
    yield components.callout(CalloutData(variant=variant, title=title, content=content))
    yield "Shown."


@tool
async def suggest_next(prompt: str, options: list[GuidingQuestionOption]):
    """End an answer with a question that suggests where to go next.

    Choosing an option sends its message as the end user's next message, so
    end your turn after this.
    """
    yield components.guiding_question(prompt, _SUGGESTIONS.validate_python(options))
    yield "Shown. The end user's next message will be their choice, or something else."


@tool(context=True)
def ask_single_select(prompt: str, options: list[Option], tool_context: ToolContext) -> str:
    """Ask the end user to choose one of a few options, and wait for the answer.

    Args:
        prompt: The question.
        options: Short labels, each with an id you'll get back. Mark an
            option such as "None of these" exclusive.
    """
    choices = _OPTIONS.validate_python(options)
    question = components.single_select(prompt, choices, component_id(tool_context.tool_use["toolUseId"]))
    answer = _SINGLE_SELECT_ANSWER.validate_python(tool_context.interrupt(INTERRUPT, reason=question.to_json()))

    if isinstance(answer, SingleSelectResponseData):
        return _chose([o for o in choices if o.id == answer.option_id])
    option = _option_named(answer.text, choices)
    return _chose([option]) if option else f"The end user didn't choose an option. They wrote: {answer.text}"


@tool(context=True)
def ask_multiple_select(prompt: str, options: list[Option], tool_context: ToolContext) -> str:
    """Ask the end user to choose any of a few options, and wait for the answer.

    Args:
        prompt: The question.
        options: Short labels, each with an id you'll get back. Mark an
            option such as "None of these" exclusive.
    """
    choices = _OPTIONS.validate_python(options)
    question = components.multiple_select(prompt, choices, component_id(tool_context.tool_use["toolUseId"]))
    answer = _MULTIPLE_SELECT_ANSWER.validate_python(tool_context.interrupt(INTERRUPT, reason=question.to_json()))

    if isinstance(answer, MultipleSelectResponseData):
        return _chose([o for o in choices if o.id in answer.option_ids])
    option = _option_named(answer.text, choices)
    return _chose([option]) if option else f"The end user didn't choose any options. They wrote: {answer.text}"


@tool
def send_summary() -> str:
    """Email the end user a summary of this conversation.

    A stand-in: nothing is sent.
    """
    return "Sent."


CONFIRMATIONS = {
    "send_summary": lambda _input: ConfirmationData(
        prompt="Send a summary of this conversation to your email address?",
        confirm_label="Send it",
        decline_label="Don't send it",
    ),
}
"""Tools that need the end user's confirmation, and what to ask."""


class Confirmations(HookProvider):
    """Asks the end user to confirm before a tool in CONFIRMATIONS runs.

    The tool runs only on a response that confirms, or on the confirm label
    typed exactly. Anything else cancels it, and the model is told what the
    end user said, so a typed reply is never taken as a yes.
    """

    def register_hooks(self, registry: HookRegistry, **kwargs: Any) -> None:
        registry.add_callback(BeforeToolCallEvent, self.confirm)

    def confirm(self, event: BeforeToolCallEvent) -> None:
        ask = CONFIRMATIONS.get(event.tool_use["name"])
        if not ask:
            return
        data = ask(event.tool_use["input"])
        question = components.confirmation(data, component_id(event.tool_use["toolUseId"]))
        answer = _CONFIRMATION_ANSWER.validate_python(event.interrupt(INTERRUPT, reason=question.to_json()))

        if isinstance(answer, ConfirmationResponseData):
            confirmed = answer.confirmed
        elif (words := answer.text.strip().lower()) in (data.confirm_label.lower(), data.decline_label.lower()):
            confirmed = words == data.confirm_label.lower()
        else:
            event.cancel_tool = f"Not confirmed. The end user wrote instead: {answer.text}"
            return
        if not confirmed:
            event.cancel_tool = "The end user declined."


TOOLS = [
    search_guidance,
    show_sources,
    show_callout,
    suggest_next,
    ask_single_select,
    ask_multiple_select,
    send_summary,
]

MAKES = {
    "search_guidance": [],
    "show_sources": ["sources"],
    "show_callout": ["callout"],
    "suggest_next": ["guidingQuestion"],
    "ask_single_select": ["singleSelect"],
    "ask_multiple_select": ["multipleSelect"],
    "send_summary": ["confirmation"],
}
"""The components each tool makes. send_summary needs a confirmation, so
it's only offered where the end user can confirm."""


def tools_for(version: Version) -> list:
    """The tools that make only components the version has."""
    return [t for t in TOOLS if all(components.has(version, name) for name in MAKES[t.tool_name])]
