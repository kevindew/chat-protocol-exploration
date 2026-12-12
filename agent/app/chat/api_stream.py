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
    yield InvokeStartedEvent(data=InvokeStartedData(message_id=message_id, created_at=datetime.now(UTC)))
    for data in agent_stream:
        if "error" in data:
            yield InvokeFailedEvent(data=Error(error="The agent could not finish the message"))
            return
        yield AGENT_EVENT.validate_python(data)
    feedback_url = f"/v1/conversations/{conversation_id}/messages/{message_id}/feedback"
    yield InvokeSucceededEvent(data=InvokeSucceededData(message_id=message_id, feedback_url=feedback_url))


def server_sent_event(event: StreamEvent) -> str:
    serialized = event.to_json()
    return f"event: {serialized['event']}\ndata: {json.dumps(serialized['data'], ensure_ascii=False)}\n\n"
