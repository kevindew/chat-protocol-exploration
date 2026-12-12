"""Structured components as the API sends them, each with its fallback.

The agent writes a component's data. This module gives it an id and a
fallback: the Markdown a client shows when it can't show the component.
"""

import uuid
from typing import Any

Component = dict[str, Any]

VERSIONS = ("2026-12-01", "2027-03-01", "2027-06-01")
"""The API's versions, oldest first."""

SINCE = {
    "sources": "2026-12-01",
    "callout": "2026-12-01",
    "singleSelect": "2027-03-01",
    "multipleSelect": "2027-03-01",
    "confirmation": "2027-03-01",
    "guidingQuestion": "2027-03-01",
    "guardrailTriggered": "2027-03-01",
}
"""The version each component the agent makes arrived in."""


def has(version: str, name: str) -> bool:
    return version >= SINCE[name]


def structured(name: str, data: dict[str, Any], fallback: str, component_id: str | None = None) -> Component:
    return {
        "id": component_id or str(uuid.uuid4()),
        "type": "structuredComponent",
        "component": name,
        "data": data,
        "fallback": [{"type": "markdown", "text": fallback}],
    }


def _with_title(title: str | None, content: str) -> str:
    return f"**{title}.** {content}" if title else content


def _list(head: str, lines: list[str]) -> str:
    return head + "\n\n" + "\n".join(f"- {line}" for line in lines)


def sources(items: list[dict[str, str]]) -> Component:
    return structured(
        "sources",
        {"sources": items},
        _list("Sources:", [f"[{s['title']}]({s['url']})" for s in items]),
    )


def callout(variant: str, content: str, title: str | None = None) -> Component:
    data = {"variant": variant, **({"title": title} if title else {}), "content": content}
    return structured("callout", data, _with_title(title, content))


def single_select(prompt: str, options: list[dict[str, Any]], component_id: str) -> Component:
    return structured(
        "singleSelect",
        {"prompt": prompt, "options": options},
        _list(prompt, [o["label"] for o in options]),
        component_id,
    )


def multiple_select(prompt: str, options: list[dict[str, Any]], component_id: str) -> Component:
    return structured(
        "multipleSelect",
        {"prompt": prompt, "options": options},
        _list(prompt, [o["label"] for o in options]),
        component_id,
    )


def confirmation(prompt: str, confirm_label: str, decline_label: str, component_id: str) -> Component:
    return structured(
        "confirmation",
        {"prompt": prompt, "confirmLabel": confirm_label, "declineLabel": decline_label},
        f'{prompt}\n\nSay "{confirm_label}" or "{decline_label}".',
        component_id,
    )


def guiding_question(prompt: str, options: list[dict[str, str]]) -> Component:
    return structured("guidingQuestion", {"prompt": prompt, "options": options}, prompt)


def guardrail_triggered(guardrail: str, title: str, content: str) -> Component:
    return structured(
        "guardrailTriggered",
        {"guardrail": guardrail, "title": title, "content": content},
        _with_title(title, content),
    )
