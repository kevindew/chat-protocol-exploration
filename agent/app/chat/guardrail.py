"""A stand-in for a guardrail on the end user's message, such as Amazon
Bedrock Guardrails: it catches National Insurance numbers.

A message it catches never reaches the model. The agent answers with a
notice written in advance.
"""

import re

import components
from stream import Event, whole

_NATIONAL_INSURANCE_NUMBER = re.compile(r"\b[A-Z]{2}\s?(?:\d{2}\s?){3}[A-D]\b", re.IGNORECASE)


def check(text: str) -> list[Event]:
    """The events to send instead of invoking the model, if the guardrail catches the text."""
    if not _NATIONAL_INSURANCE_NUMBER.search(text):
        return []
    return [
        whole(
            components.guardrail_triggered(
                "personalInformation",
                "Remove personal information",
                "Your message included a National Insurance number. Don’t share personal details such as your "
                "National Insurance number, bank details or address in this chat. Ask your question again "
                "without the number.",
            )
        )
    ]
