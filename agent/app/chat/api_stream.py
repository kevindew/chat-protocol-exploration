"""What the API adds to the agent's stream, for trying the agent without it.

The agent streams the events that build the assistant message. The API
opens the stream with `invokeStarted` and closes it with `invokeSucceeded`,
or with `invokeFailed` when AgentCore ends the agent's stream with an error.
The real API also stores the exchange and presents the events in the
client's version. This leaves those out.

AgentCore sends each of the agent's events as a Server-Sent Event of JSON
`data` alone, and an error as JSON with an `error` field. The API names
each event, as its clients expect.
"""

import json
from collections.abc import Iterable, Iterator
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from models import (
    AGENT_EVENT,
    Error,
    InvokeFailedEvent,
    InvokeStartedData,
    InvokeStartedEvent,
    InvokeSucceededData,
    InvokeSucceededEvent,
    StreamEvent,
)


def invocation(conversation_id: str, agent_stream: Iterable[dict[str, Any]]) -> Iterator[StreamEvent]:
    """The API's stream for the agent's, as AgentCore sends it."""
    message_id = uuid4()
    yield InvokeStartedEvent(data=InvokeStartedData(message_id=message_id, received_at=datetime.now(UTC)))
    first_output_at = None
    for data in agent_stream:
        if "error" in data:
            yield InvokeFailedEvent(data=Error(error="The agent could not finish the message"))
            return
        event = AGENT_EVENT.validate_python(data)
        if first_output_at is None and _is_output(event):
            first_output_at = datetime.now(UTC)
        yield event
    created_at = datetime.now(UTC)
    yield InvokeSucceededEvent(
        data=InvokeSucceededData(
            message_id=message_id,
            feedback_url=f"/conversations/{conversation_id}/messages/{message_id}/feedback",
            first_output_at=first_output_at or created_at,
            created_at=created_at,
        )
    )


def _is_output(event: StreamEvent) -> bool:
    """Whether the event sends some of the assistant message itself, not an activity."""
    return event.event.startswith(("textComponent", "structuredComponent", "unsupportedComponent"))


def server_sent_event(event: StreamEvent) -> str:
    serialized = event.to_json()
    return f"event: {serialized['event']}\ndata: {json.dumps(serialized['data'], ensure_ascii=False)}\n\n"
