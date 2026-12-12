"""What the API adds to the agent's stream, for trying the agent without it.

The agent streams the events that build the assistant message. The API
opens the stream with `invokeStarted` and closes it with `invokeSucceeded`,
or with `invokeFailed` when AgentCore ends the agent's stream with an error.
The real API also stores the exchange and presents the events in the
client's version. This leaves those out.

AgentCore sends each of the agent's events as a Server-Sent Event of JSON
`data` alone. The API names each event, as its clients expect.
"""

import json
import uuid
from collections.abc import Iterable, Iterator
from datetime import UTC, datetime
from typing import Any

Event = dict[str, Any]


def invocation(conversation_id: str, agent_events: Iterable[Event]) -> Iterator[Event]:
    message_id = str(uuid.uuid4())
    yield {"event": "invokeStarted", "data": {"messageId": message_id, "createdAt": datetime.now(UTC).isoformat()}}
    for event in agent_events:
        if "error" in event:
            yield {"event": "invokeFailed", "data": {"error": "The agent could not finish the message"}}
            return
        yield event
    yield {
        "event": "invokeSucceeded",
        "data": {
            "messageId": message_id,
            "feedbackUrl": f"/v1/conversations/{conversation_id}/messages/{message_id}/feedback",
        },
    }


def server_sent_event(event: Event) -> str:
    return f"event: {event['event']}\ndata: {json.dumps(event['data'], ensure_ascii=False)}\n\n"
