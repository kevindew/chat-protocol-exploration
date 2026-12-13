"""The agent's scenarios, run with the scripted model.

Every event the agent sends is checked against the OpenAPI document by
Chat.send.
"""

import asyncio

import pytest
from conftest import SCHEMAS, STREAM_EVENT, Chat, components_sent, payload, response_to, text_sent
from pydantic import ValidationError

from components import SINCE
from main import respond
from model.scenarios import EMPLOYMENT_TEXT, SITUATION_TEXT
from models import VERSIONS
from tools import MAKES


def test_streams_text_then_ends_it(chat: Chat) -> None:
    events = chat.send("How do I claim sick pay?")

    assert [e["event"] for e in events[:2]] == ["textComponentStarted", "textComponentDelta"]
    ended = next(e for e in events if e["event"] == "textComponentEnded")
    assert ended["data"]["componentId"] == events[0]["data"]["componentId"]
    assert text_sent(events).startswith("Tell your employer")


def test_shows_a_component_after_the_text(chat: Chat) -> None:
    events = chat.send("How do I claim sick pay?")

    assert events[-1]["event"] == "structuredComponent"
    (callout,) = components_sent(events)
    assert callout["component"] == "callout"
    assert callout["fallback"][0]["content"].startswith("**Tell your employer within 7 days.**")


def test_shows_a_tools_activity_while_it_runs(chat: Chat) -> None:
    events = chat.send("Tell me about sick pay")

    started, cleared = [e for e in events if e["event"] == "activitySnapshot"]
    assert started["data"]["data"] == {"text": "Searching guidance"}
    assert cleared["data"] == {**started["data"], "data": None}
    assert events.index(cleared) < [e["event"] for e in events].index("textComponentStarted")
    assert [c["component"] for c in components_sent(events)] == ["sources"]


class TestSingleSelect:
    def ask(self, chat: Chat) -> dict:
        (question,) = components_sent(chat.send("Can I get sick pay?"))
        assert question["component"] == "singleSelect"
        return question

    def test_a_response_answers_it(self, chat: Chat) -> None:
        question = self.ask(chat)
        events = chat.send("Self-employed", response_to(question, {"optionId": "selfEmployed"}))
        assert text_sent(events) == EMPLOYMENT_TEXT["selfEmployed"]

    def test_typing_an_options_label_answers_it(self, chat: Chat) -> None:
        # As a client on a version without the component would.
        self.ask(chat)
        assert text_sent(chat.send("employed")) == EMPLOYMENT_TEXT["employed"]

    def test_other_text_goes_to_the_model(self, chat: Chat) -> None:
        self.ask(chat)
        assert text_sent(chat.send("I'm a contractor")).endswith("what you wrote: I'm a contractor")

    def test_once_answered_the_next_message_starts_afresh(self, chat: Chat) -> None:
        self.ask(chat)
        chat.send("Employed")
        assert components_sent(chat.send("How do I claim sick pay?"))[0]["component"] == "callout"


class TestMultipleSelect:
    def test_a_response_answers_it(self, chat: Chat) -> None:
        (question,) = components_sent(chat.send("What help can I get?"))
        events = chat.send(
            "I have children, I care for someone", response_to(question, {"optionIds": ["children", "carer"]})
        )
        assert text_sent(events).endswith(f"{SITUATION_TEXT['children']}\n{SITUATION_TEXT['carer']}")


class TestConfirmation:
    def ask(self, chat: Chat) -> dict:
        events = chat.send("Email me a summary")
        (question,) = components_sent(events)
        assert question["component"] == "confirmation"
        return question

    def test_confirming_runs_the_tool(self, chat: Chat) -> None:
        question = self.ask(chat)
        events = chat.send("Send it", response_to(question, {"confirmed": True}))
        assert text_sent(events).startswith("Done.")

    def test_declining_cancels_the_tool(self, chat: Chat) -> None:
        question = self.ask(chat)
        events = chat.send("Don't send it", response_to(question, {"confirmed": False}))
        assert text_sent(events) == "OK, I won't send anything."

    def test_typing_the_confirm_label_runs_the_tool(self, chat: Chat) -> None:
        self.ask(chat)
        assert text_sent(chat.send("send it")).startswith("Done.")

    @pytest.mark.parametrize("text", ["Yes please", "Actually, what's in it?"])
    def test_other_text_never_runs_the_tool(self, chat: Chat, text: str) -> None:
        self.ask(chat)
        assert text_sent(chat.send(text)) == "OK, I won't send anything."


def test_suggestions_end_the_turn_and_come_back_as_text(chat: Chat) -> None:
    (suggestions,) = components_sent(chat.send("Hello"))
    assert suggestions["component"] == "guidingQuestion"

    choice = suggestions["data"]["options"][0]["message"]
    assert [c["component"] for c in components_sent(chat.send(choice))] == ["sources"]


def test_the_guardrail_answers_instead_of_the_model(chat: Chat) -> None:
    (events,) = [chat.send("My National Insurance number is QQ 12 34 56 C")]

    assert [e["event"] for e in events] == ["structuredComponent"]
    assert components_sent(events)[0]["data"]["guardrail"] == "personalInformation"


def test_a_failure_ends_the_stream_with_an_error(chat: Chat) -> None:
    # AgentCore sends the error as the stream's last event, and the API
    # sends invokeFailed.
    sent = []

    async def invoke() -> None:
        async for event in respond(chat.session_id, payload("fail")):
            sent.append(event.to_json())

    with pytest.raises(RuntimeError):
        asyncio.run(invoke())
    assert text_sent(sent) == "Tell your employer you're sick by "


class TestVersions:
    # Chat.send checks every event against the version's stream, so these
    # fail if the agent sends a component the version doesn't have.

    def test_without_a_component_the_agent_asks_in_text(self, chat: Chat) -> None:
        events = chat.send("Can I get sick pay?", version="2026-12-01")
        assert components_sent(events) == []
        assert text_sent(chat.send("Employed", version="2026-12-01")) == EMPLOYMENT_TEXT["employed"]

    def test_without_confirmations_the_agent_doesnt_act(self, chat: Chat) -> None:
        events = chat.send("Email me a summary", version="2026-12-01")
        assert components_sent(events) == []
        assert "can't" in text_sent(events)

    def test_components_the_version_has_are_still_sent(self, chat: Chat) -> None:
        events = chat.send("Tell me about sick pay", version="2026-12-01")
        assert [c["component"] for c in components_sent(events)] == ["sources"]

    def test_a_question_asked_in_a_later_version_can_be_answered_from_an_earlier_one(self, chat: Chat) -> None:
        chat.send("Can I get sick pay?", version="2027-03-01")
        assert text_sent(chat.send("Not working", version="2026-12-01")) == EMPLOYMENT_TEXT["notWorking"]

    def test_the_guardrail_notice_is_text_before_its_version(self, chat: Chat) -> None:
        events = chat.send("My number is QQ 12 34 56 C", version="2026-12-01")
        assert [e["event"] for e in events] == ["textComponent"]

    def test_an_unknown_version_is_refused(self, chat: Chat) -> None:
        with pytest.raises(ValidationError, match="version"):
            chat.send("Hello", version="2025-01-01")


@pytest.mark.parametrize("name", sorted({n for names in MAKES.values() for n in names}))
def test_components_arrive_in_the_versions_the_document_says(name: str) -> None:
    def has(version: str) -> bool:
        family = STREAM_EVENT[version].removesuffix("StreamEvent")
        return name in SCHEMAS[f"{family}StructuredComponent"]["discriminator"]["mapping"]

    assert [v for v in VERSIONS if has(v)] == [v for v in VERSIONS if v >= SINCE[name]]
