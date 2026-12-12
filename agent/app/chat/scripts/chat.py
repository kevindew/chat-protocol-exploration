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
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).parents[1]))

from api_stream import Event, invocation, server_sent_event
from components import VERSIONS

URL = "http://localhost:8080/invocations"


def agent_events(session_id: str, version: str, user_message: dict[str, Any]) -> Iterator[Event]:
    """The agent's events, read from AgentCore's Server-Sent Events."""
    request = urllib.request.Request(
        URL,
        data=json.dumps({"version": version, "endUserId": "end-user", "userMessage": user_message}).encode(),
        headers={"Content-Type": "application/json", "X-Amzn-Bedrock-AgentCore-Runtime-Session-Id": session_id},
    )
    with urllib.request.urlopen(request) as response:
        for line in response:
            if line.startswith(b"data: "):
                yield json.loads(line[len(b"data: ") :])


def user_message(text: str, response: dict[str, Any] | None) -> dict[str, Any]:
    return {
        "id": str(uuid.uuid4()),
        "role": "user",
        "createdAt": datetime.now(UTC).isoformat(),
        "components": [
            {"id": str(uuid.uuid4()), "type": "textComponent", "content": [{"type": "plain", "text": text}]}
        ],
        **({"response": response} if response else {}),
    }


def labels(component: dict[str, Any]) -> list[str]:
    """The labels of a component's answers, if it takes responses."""
    data = component["data"]
    match component["component"]:
        case "confirmation":
            return [data["confirmLabel"], data["declineLabel"]]
        case "singleSelect" | "multipleSelect":
            return [o["label"] for o in data["options"]]
    return []


def response_for(question: dict[str, Any], text: str) -> tuple[str, dict[str, Any]] | None:
    """The text and response for an answer typed as option numbers, if it is one."""
    numbers = [int(n) for n in text.replace(" ", "").split(",") if n.isdigit()]
    options = labels(question)
    if not numbers or len(numbers) != text.count(",") + 1 or not all(0 < n <= len(options) for n in numbers):
        return None
    if question["component"] != "multipleSelect" and len(numbers) > 1:
        return None
    match question["component"]:
        case "confirmation":
            data = {"confirmed": numbers[0] == 1}
        case "singleSelect":
            data = {"optionId": question["data"]["options"][numbers[0] - 1]["id"]}
        case _:
            data = {"optionIds": [question["data"]["options"][n - 1]["id"] for n in numbers]}
    response = {"type": "componentResponse", "component": question["component"], "componentId": question["id"]}
    return ", ".join(options[n - 1] for n in numbers), {**response, "data": data}


def main() -> None:
    version = sys.argv[1] if len(sys.argv) > 1 else VERSIONS[-1]
    conversation_id = str(uuid.uuid4())
    question: dict[str, Any] | None = None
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

        question = None
        for event in invocation(conversation_id, agent_events(conversation_id, version, user_message(text, response))):
            print(server_sent_event(event), end="")
            if event["event"] == "structuredComponent" and labels(event["data"]["component"]):
                question = event["data"]["component"]

        for number, label in enumerate(labels(question) if question else [], start=1):
            print(f"  {number}. {label}")


if __name__ == "__main__":
    main()
