"""The agent's tools: how the model shows components and asks the end user.

Three kinds of tool:

- Tools that show a component, such as sources. They yield the component,
  which goes out in the stream, and return straight away.
- Tools that ask a question with options. They interrupt the agent with
  the component, and the invocation ends. The next user message resumes
  them: with a response to the component, or with text the end user typed.
- Tools that act for the end user, such as sending an email. The
  Confirmations hook interrupts before they run, with a confirmation.

A tool's yields are stream data for the API (see stream.py). Its last
yield, or its return value, is what the model reads.
"""

import uuid
from typing import Any, NotRequired, TypedDict

from strands import ToolContext, tool
from strands.hooks import BeforeToolCallEvent, HookProvider, HookRegistry

import components

INTERRUPT = "component"
"""The name of every interrupt that asks the end user something."""

# A component's id comes from the tool call that made it, so the tool makes
# the same component when it runs again to resume.
_IDS = uuid.UUID("7d1d4a8e-7a43-4c63-9a8a-2f3c2c1a6b55")


def component_id(tool_use_id: str) -> str:
    return str(uuid.uuid5(_IDS, tool_use_id))


class Source(TypedDict):
    title: str
    url: str


class Option(TypedDict):
    id: str
    label: str
    exclusive: NotRequired[bool]


class Suggestion(TypedDict):
    label: str
    message: str


def _typed(answer: dict[str, Any]) -> str | None:
    """The text, if the end user typed instead of responding."""
    return answer.get("text")


def _option_named(text: str, options: list[Option]) -> Option | None:
    """The option whose label the end user typed, as the mock API matches it."""
    words = text.strip().lower()
    return next((o for o in options if o["label"].lower() == words), None)


@tool
async def search_guidance(query: str):
    """Search guidance for pages that answer the end user's question.

    A stand-in for a real search: it always finds the same pages.
    """
    yield {"activity": "Searching guidance"}
    yield [
        {"title": "Statutory Sick Pay (SSP)", "url": "https://www.example.org/statutory-sick-pay"},
        {"title": "Taking sick leave", "url": "https://www.example.org/taking-sick-leave"},
    ]


@tool
async def show_sources(sources: list[Source]):
    """Show the pages an answer came from, after the answer."""
    yield {"component": components.sources(sources)}
    yield "Shown."


@tool
async def show_callout(variant: str, content: str, title: str | None = None):
    """Set apart something the end user mustn't miss.

    Args:
        variant: important, or warning for something that could cost them.
        content: What they need to know.
        title: A short heading.
    """
    yield {"component": components.callout(variant, content, title)}
    yield "Shown."


@tool
async def suggest_next(prompt: str, options: list[Suggestion]):
    """End an answer with a question that suggests where to go next.

    Choosing an option sends its message as the end user's next message, so
    end your turn after this.
    """
    yield {"component": components.guiding_question(prompt, options)}
    yield "Shown. The end user's next message will be their choice, or something else."


@tool(context=True)
def ask_single_select(prompt: str, options: list[Option], tool_context: ToolContext) -> str:
    """Ask the end user to choose one of a few options, and wait for the answer."""
    question = components.single_select(prompt, options, component_id(tool_context.tool_use["toolUseId"]))
    answer = tool_context.interrupt(INTERRUPT, reason=question)

    text = _typed(answer)
    option = _option_named(text, options) if text else next(o for o in options if o["id"] == answer["optionId"])
    if option:
        return f"The end user chose {option['label']} (id {option['id']})."
    return f"The end user didn't choose an option. They wrote: {text}"


@tool(context=True)
def ask_multiple_select(prompt: str, options: list[Option], tool_context: ToolContext) -> str:
    """Ask the end user to choose any of a few options, and wait for the answer."""
    question = components.multiple_select(prompt, options, component_id(tool_context.tool_use["toolUseId"]))
    answer = tool_context.interrupt(INTERRUPT, reason=question)

    text = _typed(answer)
    if text:
        option = _option_named(text, options)
        chosen = [option] if option else []
    else:
        chosen = [o for o in options if o["id"] in answer["optionIds"]]
    if chosen:
        return "The end user chose: " + ", ".join(f"{o['label']} (id {o['id']})" for o in chosen) + "."
    return f"The end user didn't choose any options. They wrote: {text}"


@tool
def send_summary() -> str:
    """Email the end user a summary of this conversation.

    A stand-in: nothing is sent.
    """
    return "Sent."


CONFIRMATIONS = {
    "send_summary": lambda _input: (
        "Send a summary of this conversation to your email address?",
        "Send it",
        "Don't send it",
    ),
}
"""Tools that need the end user's confirmation: what to ask, and the labels."""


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
        prompt, confirm_label, decline_label = ask(event.tool_use["input"])
        question = components.confirmation(
            prompt, confirm_label, decline_label, component_id(event.tool_use["toolUseId"])
        )
        answer = event.interrupt(INTERRUPT, reason=question)

        text = _typed(answer)
        if text is None:
            confirmed = answer["confirmed"]
        elif text.strip().lower() in (confirm_label.lower(), decline_label.lower()):
            confirmed = text.strip().lower() == confirm_label.lower()
        else:
            event.cancel_tool = f"Not confirmed. The end user wrote instead: {text}"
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


def tools_for(version: str) -> list:
    """The tools that make only components the version has."""
    return [t for t in TOOLS if all(components.has(version, name) for name in MAKES[t.tool_name])]
