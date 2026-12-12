"""Chat with the agent that `agentcore dev` runs, and see the API's stream.

    uv run python scripts/chat.py [version]

The version is the API version the client asks for: the latest, unless
you give one, such as 2026-12-01.

Type a message and press Enter. When the agent asks a question with
options, type an option's number to respond to it, as a client that shows
the component would, or numbers such as 1,3 to choose several. Anything
else is sent as text, as a client that shows the fallback would.
"""

import json
import sys
import urllib.request
import uuid
from collections.abc import Iterator
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).parents[1]))

from api_stream import invocation, server_sent_event
from models import (
    VERSIONS,
    ComponentResponse,
    ConfirmationComponent,
    ConfirmationResponse,
    ConfirmationResponseData,
    InvocationPayload,
    MultipleSelectComponent,
    MultipleSelectResponse,
    MultipleSelectResponseData,
    SingleSelectComponent,
    SingleSelectResponse,
    SingleSelectResponseData,
    StructuredComponentEvent,
    UserMessage,
)

URL = "http://localhost:8080/invocations"

Question = SingleSelectComponent | MultipleSelectComponent | ConfirmationComponent


def agent_stream(session_id: str, payload: InvocationPayload) -> Iterator[dict[str, Any]]:
    """The agent's events, read from AgentCore's Server-Sent Events."""
    request = urllib.request.Request(
        URL,
        data=json.dumps(payload.to_json()).encode(),
        headers={"Content-Type": "application/json", "X-Amzn-Bedrock-AgentCore-Runtime-Session-Id": session_id},
    )
    with urllib.request.urlopen(request) as response:
        for line in response:
            if line.startswith(b"data: "):
                yield json.loads(line[len(b"data: ") :])


def labels(question: Question) -> list[str]:
    if isinstance(question, ConfirmationComponent):
        return [question.data.confirm_label, question.data.decline_label]
    return [o.label for o in question.data.options]


def response_for(question: Question, text: str) -> tuple[str, ComponentResponse] | None:
    """The text and response for an answer typed as option numbers, if it is one."""
    numbers = [int(n) for n in text.replace(" ", "").split(",") if n.isdigit()]
    options = labels(question)
    if not numbers or len(numbers) != text.count(",") + 1 or not all(0 < n <= len(options) for n in numbers):
        return None
    if not isinstance(question, MultipleSelectComponent) and len(numbers) > 1:
        return None
    match question:
        case ConfirmationComponent():
            response = ConfirmationResponse(
                component_id=question.id, data=ConfirmationResponseData(confirmed=numbers[0] == 1)
            )
        case SingleSelectComponent():
            option_id = question.data.options[numbers[0] - 1].id
            response = SingleSelectResponse(
                component_id=question.id, data=SingleSelectResponseData(option_id=option_id)
            )
        case MultipleSelectComponent():
            option_ids = [question.data.options[n - 1].id for n in numbers]
            response = MultipleSelectResponse(
                component_id=question.id, data=MultipleSelectResponseData(option_ids=option_ids)
            )
    return ", ".join(options[n - 1] for n in numbers), response


def main() -> None:
    version = sys.argv[1] if len(sys.argv) > 1 else VERSIONS[-1]
    conversation_id = str(uuid.uuid4())
    question: Question | None = None
    print(__doc__)
    while True:
        try:
            text = input("> ").strip()
        except EOFError:
            return
        if not text:
            continue

        response = None
        answered = response_for(question, text) if question else None
        if answered:
            text, response = answered

        payload = InvocationPayload(
            version=version, end_user_id="end-user", user_message=UserMessage.new(text, response)
        )
        question = None
        for event in invocation(conversation_id, agent_stream(conversation_id, payload)):
            print(server_sent_event(event), end="")
            if isinstance(event, StructuredComponentEvent) and isinstance(event.data.component, Question):
                question = event.data.component

        for number, label in enumerate(labels(question) if question else [], start=1):
            print(f"  {number}. {label}")


if __name__ == "__main__":
    main()
