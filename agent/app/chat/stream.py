"""Turns a Strands agent's stream into the API's stream events.

The agent sends the events that build the assistant message and show its
activity. The API adds the rest, because it owns the ids, storage and URLs
they carry: `invokeStarted` before, then `invokeSucceeded` when the agent's
stream ends, or `invokeFailed` when it ends with an error.

Each event is a dict of `event` and `data`, as the API sends it.
"""

import uuid
from collections.abc import AsyncIterator
from typing import Any

from strands.interrupt import Interrupt

Event = dict[str, Any]


def _event(name: str, data: dict[str, Any]) -> Event:
    return {"event": name, "data": data}


def whole(component: dict[str, Any]) -> Event:
    """A structured component, sent whole."""
    return _event("structuredComponent", {"component": component})


class ApiStream:
    """Converts one invocation's stream. Afterwards, `interrupts` holds the
    questions waiting for the end user, if the agent stopped to ask."""

    def __init__(self) -> None:
        self.interrupts: list[Interrupt] = []
        self._text_id: str | None = None
        self._activities: dict[str, str] = {}  # tool use id -> activity id

    async def convert(self, strands_events: AsyncIterator[dict[str, Any]]) -> AsyncIterator[Event]:
        async for strands_event in strands_events:
            for event in self._events_for(strands_event):
                yield event
        for event in self._end_text():
            yield event

    def _events_for(self, strands_event: dict[str, Any]) -> list[Event]:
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

    def _model_events(self, model_event: dict[str, Any]) -> list[Event]:
        delta = model_event.get("contentBlockDelta", {}).get("delta", {}).get("text")
        if delta:
            events = []
            if self._text_id is None:
                self._text_id = str(uuid.uuid4())
                events.append(_event("textComponentStarted", {"componentId": self._text_id, "contentType": "markdown"}))
            events.append(_event("textComponentDelta", {"componentId": self._text_id, "delta": delta}))
            return events
        if "contentBlockStop" in model_event or "messageStop" in model_event:
            return self._end_text()
        return []

    def _end_text(self) -> list[Event]:
        if self._text_id is None:
            return []
        ended = _event("textComponentEnded", {"componentId": self._text_id})
        self._text_id = None
        return [ended]

    def _tool_events(self, tool_use_id: str, data: Any) -> list[Event]:
        # A tool's last yield, what the model reads, comes here too.
        if not isinstance(data, dict):
            return []
        if "component" in data:
            return [whole(data["component"])]
        if "activity" in data:
            activity_id = self._activities.setdefault(tool_use_id, str(uuid.uuid4()))
            return [
                _event(
                    "activitySnapshot",
                    {"activityId": activity_id, "type": "status", "data": {"text": data["activity"]}},
                )
            ]
        return []

    def _tool_results(self, message: dict[str, Any]) -> list[Event]:
        """Clears a tool's activity when it finishes."""
        if message["role"] != "user":
            return []
        events = []
        for block in message["content"]:
            activity_id = self._activities.pop(block.get("toolResult", {}).get("toolUseId", ""), None)
            if activity_id:
                events.append(_event("activitySnapshot", {"activityId": activity_id, "type": "status", "data": None}))
        return events

    def _questions(self, result: Any) -> list[Event]:
        """The components the agent stopped to ask, sent once it stops."""
        if result.stop_reason != "interrupt":
            return []
        self.interrupts = list(result.interrupts)
        return [whole(interrupt.reason) for interrupt in self.interrupts]
