"""Turns a Strands agent's stream into the API's stream events.

The agent sends the events that build the assistant message and show its
activity. The API adds the rest, because it owns the ids, storage and URLs
they carry: `invokeStarted` before, then `invokeSucceeded` when the agent's
stream ends, or `invokeFailed` when it ends with an error.
"""

from collections.abc import AsyncIterator
from typing import Any
from uuid import UUID, uuid4

from strands.interrupt import Interrupt

from models import (
    STRUCTURED_COMPONENT,
    ActivitySnapshotEvent,
    AgentEvent,
    Status,
    StatusActivity,
    StructuredComponent,
    StructuredComponentBase,
    StructuredComponentEvent,
    StructuredComponentEventData,
    TextComponentDeltaData,
    TextComponentDeltaEvent,
    TextComponentEndedData,
    TextComponentEndedEvent,
    TextComponentStartedData,
    TextComponentStartedEvent,
)


def whole(component: StructuredComponent) -> StructuredComponentEvent:
    """A structured component, sent whole."""
    return StructuredComponentEvent(data=StructuredComponentEventData(component=component))


class ApiStream:
    """Converts one invocation's stream. Afterwards, `interrupts` holds the
    questions waiting for the end user, if the agent stopped to ask."""

    def __init__(self) -> None:
        self.interrupts: list[Interrupt] = []
        self._text_id: UUID | None = None
        self._activities: dict[str, UUID] = {}  # tool use id -> activity id

    async def convert(self, strands_events: AsyncIterator[dict[str, Any]]) -> AsyncIterator[AgentEvent]:
        async for strands_event in strands_events:
            for event in self._events_for(strands_event):
                yield event
        for event in self._end_text():
            yield event

    def _events_for(self, strands_event: dict[str, Any]) -> list[AgentEvent]:
        if "event" in strands_event:
            return self._model_events(strands_event["event"])
        if "tool_stream_event" in strands_event:
            stream = strands_event["tool_stream_event"]
            return self._tool_events(stream["tool_use"]["toolUseId"], stream["data"])
        if "message" in strands_event:
            return self._tool_results(strands_event["message"])
        if "result" in strands_event:
            return self._questions(strands_event["result"])
        return []

    def _model_events(self, model_event: dict[str, Any]) -> list[AgentEvent]:
        delta = model_event.get("contentBlockDelta", {}).get("delta", {}).get("text")
        if delta:
            events: list[AgentEvent] = []
            if self._text_id is None:
                self._text_id = uuid4()
                events.append(TextComponentStartedEvent(data=TextComponentStartedData(component_id=self._text_id)))
            events.append(TextComponentDeltaEvent(data=TextComponentDeltaData(component_id=self._text_id, delta=delta)))
            return events
        if "contentBlockStop" in model_event or "messageStop" in model_event:
            return self._end_text()
        return []

    def _end_text(self) -> list[AgentEvent]:
        if self._text_id is None:
            return []
        ended = TextComponentEndedEvent(data=TextComponentEndedData(component_id=self._text_id))
        self._text_id = None
        return [ended]

    def _tool_events(self, tool_use_id: str, data: Any) -> list[AgentEvent]:
        # A tool's last yield, what the model reads, comes here too.
        if isinstance(data, StructuredComponentBase):
            return [whole(data)]
        if isinstance(data, Status):
            activity_id = self._activities.setdefault(tool_use_id, uuid4())
            return [ActivitySnapshotEvent(data=StatusActivity(activity_id=activity_id, data=data))]
        return []

    def _tool_results(self, message: dict[str, Any]) -> list[AgentEvent]:
        """Clears a tool's activity when it finishes."""
        if message["role"] != "user":
            return []
        events: list[AgentEvent] = []
        for block in message["content"]:
            activity_id = self._activities.pop(block.get("toolResult", {}).get("toolUseId", ""), None)
            if activity_id:
                events.append(ActivitySnapshotEvent(data=StatusActivity(activity_id=activity_id, data=None)))
        return events

    def _questions(self, result: Any) -> list[AgentEvent]:
        """The components the agent stopped to ask, sent once it stops.

        An interrupt's reason is saved with the session, so it's the
        component's JSON.
        """
        if result.stop_reason != "interrupt":
            return []
        self.interrupts = list(result.interrupts)
        return [whole(STRUCTURED_COMPONENT.validate_python(i.reason)) for i in self.interrupts]
