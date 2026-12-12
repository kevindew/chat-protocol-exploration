"""The scripted model's scenarios, on the same subjects as the mock API's.

A scenario starts with a user message that matches its pattern. When a tool
it called finishes, the script for that tool says what comes next. When the
client's version doesn't have a tool's component, the agent isn't offered
the tool, and the scenario says what to write instead.
"""

import re
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from strands.types.content import Message, Messages


@dataclass
class Reply:
    text: str = ""
    tools: list[tuple[str, dict[str, Any]]] = field(default_factory=list)
    fail_after: int | None = None
    """Fail after streaming this many characters of the text."""
    instead: "Reply | None" = None
    """What to write when one of the tools isn't offered."""


SUGGESTED_PROMPTS = [
    "Tell me about Statutory Sick Pay",
    "Can I get Statutory Sick Pay?",
    "How do I claim sick pay?",
    "What help can I get?",
    "Email me a summary",
    "Show me a failure",
]

EMPLOYMENT = {
    "prompt": "Which of these describes you?",
    "options": [
        {"id": "employed", "label": "Employed"},
        {"id": "selfEmployed", "label": "Self-employed"},
        {"id": "notWorking", "label": "Not working"},
    ],
}

EMPLOYMENT_TEXT = {
    "employed": "As an employee, you could get Statutory Sick Pay from your employer if you're too ill to work.",
    "selfEmployed": "You can't get Statutory Sick Pay if you're self-employed, but you may be able to get "
    "Employment and Support Allowance.",
    "notWorking": "You can't get Statutory Sick Pay if you're not working. You may be able to get Universal "
    "Credit or Employment and Support Allowance.",
}

SITUATIONS = {
    "prompt": "Which of these apply to you?",
    "options": [
        {"id": "children", "label": "I have children"},
        {"id": "health", "label": "I have a disability or health condition"},
        {"id": "carer", "label": "I care for someone"},
        {"id": "none", "label": "None of these", "exclusive": True},
    ],
}

SITUATION_TEXT = {
    "children": "- Child Benefit, if you have children under 16",
    "health": "- Personal Independence Payment, for extra costs of a condition",
    "carer": "- Carer's Allowance, if you care for someone 35 hours a week",
}

SICK_PAY = (
    "You could get Statutory Sick Pay (SSP) if you're employed and too ill to work. It's paid by your "
    "employer for up to 28 weeks.\n\nYou'll get £118.75 a week, from the first day you're off sick."
)

SOURCES = [
    {"title": "Statutory Sick Pay (SSP)", "url": "https://www.example.org/statutory-sick-pay"},
    {"title": "Taking sick leave", "url": "https://www.example.org/taking-sick-leave"},
]

CANT_FOLLOW = "This scripted model can only follow the options, not what you wrote: {text}"


def _chosen(result: str) -> list[str]:
    """The ids of the options a question tool says the end user chose."""
    return re.findall(r"\(id (\w+)\)", result)


def _typed(result: str) -> str | None:
    match = re.search(r"wrote(?: instead)?: (.*)", result, re.DOTALL)
    return match[1] if match else None


def _after_single_select(result: str) -> Reply:
    chosen = _chosen(result)
    return Reply(EMPLOYMENT_TEXT[chosen[0]] if chosen else CANT_FOLLOW.format(text=_typed(result)))


def _after_multiple_select(result: str) -> Reply:
    chosen = _chosen(result)
    if not chosen:
        return Reply(CANT_FOLLOW.format(text=_typed(result)))
    help_ = [SITUATION_TEXT[c] for c in chosen if c in SITUATION_TEXT]
    if not help_:
        return Reply("Based on that, there's no extra help I can point you to.")
    return Reply("You might be able to get:\n\n" + "\n".join(help_))


def _after_send_summary(result: str) -> Reply:
    if result == "Sent.":
        return Reply("Done. The real service would send the summary now.")
    return Reply("OK, I won't send anything.")


AFTER_TOOL: dict[str, Callable[[str], Reply]] = {
    "search_guidance": lambda _: Reply(SICK_PAY, [("show_sources", {"sources": SOURCES})]),
    "ask_single_select": _after_single_select,
    "ask_multiple_select": _after_multiple_select,
    "send_summary": _after_send_summary,
}
"""What comes after each tool. Tools that only show a component end the turn."""

SCENARIOS: list[tuple[re.Pattern[str], Reply]] = [
    (
        re.compile(r"fail|error", re.IGNORECASE),
        Reply("Tell your employer you're sick by their deadline.", fail_after=31),
    ),
    (
        re.compile(r"((can|could) i (get|claim)|eligib).*(sick pay|\bssp\b)", re.IGNORECASE),
        Reply(
            "It depends on how you work.",
            [("ask_single_select", EMPLOYMENT)],
            instead=Reply("It depends on how you work. Are you employed, self-employed or not working?"),
        ),
    ),
    *[
        (re.compile(rf"^\s*{re.escape(o['label'])}\W*$", re.IGNORECASE), Reply(EMPLOYMENT_TEXT[o["id"]]))
        for o in EMPLOYMENT["options"]
    ],
    (
        re.compile(r"claim|apply", re.IGNORECASE),
        Reply(
            "Tell your employer you're sick by their deadline, or within 7 days if they don't have one.",
            [
                (
                    "show_callout",
                    {
                        "variant": "important",
                        "title": "Tell your employer within 7 days",
                        "content": "You might not get sick pay for the days before you tell them.",
                    },
                )
            ],
        ),
    ),
    (
        re.compile(r"sick pay|\bssp\b", re.IGNORECASE),
        Reply(tools=[("search_guidance", {"query": "statutory sick pay"})]),
    ),
    (
        re.compile(r"help|support|benefit", re.IGNORECASE),
        Reply(
            "There's help for different situations.",
            [("ask_multiple_select", SITUATIONS)],
            instead=Reply("There's help for different situations, such as:\n\n" + "\n".join(SITUATION_TEXT.values())),
        ),
    ),
    (
        re.compile(r"email|summary|send", re.IGNORECASE),
        Reply(
            "I can email you a summary of this conversation.",
            [("send_summary", {})],
            instead=Reply("I can't email you a summary in this version of the app."),
        ),
    ),
]

LIMITED = "This agent has a scripted model, so it only knows a few things to say."

OTHERWISE = Reply(
    LIMITED,
    [
        (
            "suggest_next",
            {
                "prompt": "What would you like to try?",
                "options": [{"label": p, "message": p} for p in SUGGESTED_PROMPTS],
            },
        )
    ],
    instead=Reply(f"{LIMITED} Try one of these:\n\n" + "\n".join(f"- {p}" for p in SUGGESTED_PROMPTS)),
)


def _tool_name(messages: Messages, tool_use_id: str) -> str:
    for message in reversed(messages):
        for block in message["content"]:
            if block.get("toolUse", {}).get("toolUseId") == tool_use_id:
                return block["toolUse"]["name"]
    raise LookupError(f"No tool use {tool_use_id}")


def _result_text(block: dict[str, Any]) -> str:
    return "".join(c.get("text", "") for c in block["toolResult"]["content"])


def _offered(reply: Reply, tools: set[str]) -> Reply:
    if reply.instead and any(name not in tools for name, _ in reply.tools):
        return reply.instead
    return reply


def reply_to(messages: Messages, tools: set[str]) -> Reply:
    """The reply to the latest message, using only the tools named."""
    return _offered(_reply(messages), tools)


def _reply(messages: Messages) -> Reply:
    latest: Message = messages[-1]
    results = [b for b in latest["content"] if "toolResult" in b]
    if results:
        block = results[-1]
        name = _tool_name(messages, block["toolResult"]["toolUseId"])
        after = AFTER_TOOL.get(name)
        return after(_result_text(block)) if after else Reply()

    text = "".join(b.get("text", "") for b in latest["content"])
    return next((reply for pattern, reply in SCENARIOS if pattern.search(text)), OTHERWISE)
