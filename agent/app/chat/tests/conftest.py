"""Helpers for invoking the agent as the API would, and checking what it
sends against the OpenAPI document."""

import asyncio
import uuid
from pathlib import Path
from typing import Any

import pytest
import yaml
from jsonschema import Draft202012Validator
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

from main import respond
from models import VERSIONS, InvocationPayload

SPEC = yaml.safe_load((Path(__file__).parents[4] / "openapi" / "chat-api.yaml").read_text())
SCHEMAS = SPEC["components"]["schemas"]
STREAM_EVENT = dict(zip(VERSIONS, ["DisplayStreamEvent", "InteractiveStreamEvent", "ExtendedStreamEvent"], strict=True))
"""Each version's stream event schema."""
LATEST = VERSIONS[-1]
_REGISTRY = Registry().with_resource("urn:spec", Resource.from_contents(SPEC, default_specification=DRAFT202012))


def validate(pointer: str, value: Any) -> None:
    """Validates against the schema at a pointer, such as `/components/schemas/Message`."""
    validator = Draft202012Validator(
        {"$ref": f"urn:spec#{pointer}"},
        registry=_REGISTRY,
        format_checker=Draft202012Validator.FORMAT_CHECKER,
    )
    validator.validate(value)


def validate_event(event: dict[str, Any], version: str = LATEST) -> None:
    """Validates an event's data against the schema for its kind of event,
    in the version's stream."""
    for branch in SCHEMAS[STREAM_EVENT[version]]["oneOf"]:
        name = branch["$ref"].rsplit("/", 1)[1]
        if SCHEMAS[name]["properties"]["event"]["const"] == event["event"]:
            validate(f"/components/schemas/{name}/properties/data/contentSchema", event["data"])
            return
    raise AssertionError(f"{event['event']} isn't an event in the {version} stream")


def user_message(text: str, response: dict[str, Any] | None = None) -> dict[str, Any]:
    message = {
        "id": str(uuid.uuid4()),
        "type": "message",
        "messageType": "user",
        "receivedAt": "2026-12-12T10:00:00Z",
        "createdAt": "2026-12-12T10:00:05Z",
        **(
            {"response": response}
            if response
            else {
                "components": [
                    {
                        "id": str(uuid.uuid4()),
                        "type": "textComponent",
                        "content": [{"type": "textContent", "content": text, "format": "plain"}],
                    }
                ]
            }
        ),
    }
    validate("/components/schemas/InteractiveUserMessage", message)
    return message


def response_to(component: dict[str, Any], data: dict[str, Any]) -> dict[str, Any]:
    return {
        "type": "componentResponse",
        "component": component["component"],
        "componentId": component["id"],
        "data": data,
    }


def payload(text: str, response: dict[str, Any] | None = None, version: str = LATEST) -> InvocationPayload:
    """What the API invokes the agent with, parsed from its JSON as the entrypoint does."""
    return InvocationPayload.model_validate(
        {"version": version, "endUserId": "end-user", "userMessage": user_message(text, response)}
    )


class Chat:
    """One conversation with the agent, invoked a message at a time."""

    def __init__(self) -> None:
        self.session_id = str(uuid.uuid4())

    def send(self, text: str, response: dict[str, Any] | None = None, version: str = LATEST) -> list[dict[str, Any]]:
        async def collect() -> list[dict[str, Any]]:
            return [event.to_json() async for event in respond(self.session_id, payload(text, response, version))]

        events = asyncio.run(collect())
        for event in events:
            validate_event(event, version)
        return events


def text_sent(events: list[dict[str, Any]]) -> str:
    return "".join(e["data"]["delta"] for e in events if e["event"] == "textComponentDelta")


def components_sent(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [e["data"]["component"] for e in events if e["event"] == "structuredComponent"]


@pytest.fixture
def chat() -> Chat:
    return Chat()
