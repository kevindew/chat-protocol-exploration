"""The agent's scenarios, run with the scripted model.

Every event the agent sends is checked against the OpenAPI document by
Chat.send.
"""

import asyncio

import pytest
from conftest import Chat, components_sent, response_to, text_sent, user_message

from main import respond
from model.scenarios import EMPLOYMENT_TEXT, SITUATION_TEXT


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
    assert callout["fallback"][0]["text"].startswith("**Tell your employer within 7 days.**")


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
        async for event in respond(chat.session_id, {"endUserId": "end-user", "userMessage": user_message("fail")}):
            sent.append(event)

    with pytest.raises(RuntimeError):
        asyncio.run(invoke())
    assert text_sent(sent) == "Tell your employer you're sick by "
