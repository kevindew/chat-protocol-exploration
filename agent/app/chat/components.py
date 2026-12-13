"""Structured components as the agent makes them, each with its fallback.

The agent writes a component's data. This module adds the fallback: the
Markdown a client shows when it can't show the component.
"""

from uuid import UUID

from models import (
    CalloutComponent,
    CalloutData,
    ConfirmationComponent,
    ConfirmationData,
    GuardrailTriggeredComponent,
    GuardrailTriggeredData,
    GuidingQuestionComponent,
    GuidingQuestionData,
    GuidingQuestionOption,
    MultipleSelectComponent,
    Option,
    SelectData,
    SingleSelectComponent,
    Source,
    SourcesComponent,
    SourcesData,
    StructuredComponent,
    TextContent,
    Version,
)

SINCE: dict[str, Version] = {
    "sources": "2026-12-01",
    "callout": "2026-12-01",
    "singleSelect": "2027-03-01",
    "multipleSelect": "2027-03-01",
    "confirmation": "2027-03-01",
    "guidingQuestion": "2027-03-01",
    "guardrailTriggered": "2027-03-01",
}
"""The version each component the agent makes arrived in."""


def has(version: Version, name: str) -> bool:
    return version >= SINCE[name]


def _markdown(text: str) -> list[TextContent]:
    return [TextContent.markdown(text)]


def _with_title(title: str | None, content: str) -> str:
    return f"**{title}.** {content}" if title else content


def _list(head: str, lines: list[str]) -> str:
    return head + "\n\n" + "\n".join(f"- {line}" for line in lines)


def sources(items: list[Source]) -> StructuredComponent:
    return SourcesComponent(
        data=SourcesData(sources=items),
        fallback=_markdown(_list("Sources:", [f"[{s.title}]({s.url})" for s in items])),
    )


def callout(data: CalloutData) -> StructuredComponent:
    return CalloutComponent(data=data, fallback=_markdown(_with_title(data.title, data.content)))


def single_select(prompt: str, options: list[Option], component_id: UUID) -> StructuredComponent:
    return SingleSelectComponent(
        id=component_id,
        data=SelectData(prompt=prompt, options=options),
        fallback=_markdown(_list(prompt, [o.label for o in options])),
    )


def multiple_select(prompt: str, options: list[Option], component_id: UUID) -> StructuredComponent:
    return MultipleSelectComponent(
        id=component_id,
        data=SelectData(prompt=prompt, options=options),
        fallback=_markdown(_list(prompt, [o.label for o in options])),
    )


def confirmation(data: ConfirmationData, component_id: UUID) -> StructuredComponent:
    return ConfirmationComponent(
        id=component_id,
        data=data,
        fallback=_markdown(f'{data.prompt}\n\nSay "{data.confirm_label}" or "{data.decline_label}".'),
    )


def guiding_question(prompt: str, options: list[GuidingQuestionOption]) -> StructuredComponent:
    return GuidingQuestionComponent(
        data=GuidingQuestionData(prompt=prompt, options=options), fallback=_markdown(prompt)
    )


def guardrail_triggered(data: GuardrailTriggeredData) -> StructuredComponent:
    return GuardrailTriggeredComponent(data=data, fallback=_markdown(_with_title(data.title, data.content)))
