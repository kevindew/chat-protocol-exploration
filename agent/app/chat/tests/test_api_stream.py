import uuid

from conftest import Chat, validate_event

from api_stream import invocation, server_sent_event
from models import TextComponentEndedData, TextComponentEndedEvent


def test_the_api_opens_and_closes_the_agents_stream(chat: Chat) -> None:
    agent_events = chat.send("How do I claim sick pay?")
    events = [e.to_json() for e in invocation(chat.session_id, agent_events)]

    for event in events:
        validate_event(event)
    assert events[0]["event"] == "invokeStarted"
    assert events[1:-1] == agent_events
    assert events[-1]["event"] == "invokeSucceeded"
    assert events[-1]["data"]["messageId"] == events[0]["data"]["messageId"]


def test_an_error_from_agentcore_fails_the_invocation() -> None:
    text = {"event": "textComponentStarted", "data": {"componentId": str(uuid.uuid4()), "contentType": "markdown"}}
    error = {"error": "boom", "error_type": "RuntimeError", "message": "An error occurred during streaming"}
    events = [e.to_json() for e in invocation(str(uuid.uuid4()), [text, error, text])]

    for event in events:
        validate_event(event)
    assert [e["event"] for e in events] == ["invokeStarted", "textComponentStarted", "invokeFailed"]


def test_events_are_named_as_the_api_sends_them() -> None:
    component_id = uuid.uuid4()
    event = TextComponentEndedEvent(data=TextComponentEndedData(component_id=component_id))
    assert server_sent_event(event) == f'event: textComponentEnded\ndata: {{"componentId": "{component_id}"}}\n\n'
