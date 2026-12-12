"""A stand-in for a guardrail on the end user's message, such as Amazon
Bedrock Guardrails: it catches National Insurance numbers.

A message it catches never reaches the model. The agent answers with a
notice written in advance.
"""

import re

import components
from models import (
    AgentEvent,
    GuardrailTriggeredData,
    TextComponent,
    TextComponentEvent,
    TextComponentEventData,
    Version,
)
from stream import whole

_NATIONAL_INSURANCE_NUMBER = re.compile(r"\b[A-Z]{2}\s?(?:\d{2}\s?){3}[A-D]\b", re.IGNORECASE)


def check(text: str, version: Version) -> list[AgentEvent]:
    """The events to send instead of invoking the model, if the guardrail
    catches the text. Before versions with the notice, it's sent as text."""
    if not _NATIONAL_INSURANCE_NUMBER.search(text):
        return []
    notice = components.guardrail_triggered(
        GuardrailTriggeredData(
            guardrail="personalInformation",
            title="Remove personal information",
            content="Your message included a National Insurance number. Don’t share personal details such as "
            "your National Insurance number, bank details or address in this chat. Ask your question again "
            "without the number.",
        )
    )
    if components.has(version, "guardrailTriggered"):
        return [whole(notice)]
    return [TextComponentEvent(data=TextComponentEventData(component=TextComponent(content=notice.fallback)))]
