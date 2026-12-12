"""The chat agent, run by AgentCore Runtime.

The API invokes it with a JSON payload:

    {"endUserId": "...", "userMessage": {...}}

`userMessage` is the user message as the API stores it, response and all.
The AgentCore session id is the conversation's id. The agent streams the
API's events for the assistant message (see stream.py).
"""

from collections.abc import AsyncIterator
from typing import Any

from bedrock_agentcore.runtime import BedrockAgentCoreApp

import guardrail
from conversation import conversation, prompt_for, remember_questions, text_of
from stream import ApiStream, Event

app = BedrockAgentCoreApp()


async def respond(session_id: str, payload: dict[str, Any]) -> AsyncIterator[Event]:
    user_message = payload["userMessage"]
    caught = guardrail.check(text_of(user_message))
    if caught:
        for event in caught:
            yield event
        return

    chat = conversation(session_id, payload["endUserId"])
    stream = ApiStream()
    async for event in stream.convert(chat.agent.stream_async(prompt_for(chat.agent, user_message))):
        yield event
    remember_questions(chat, stream.interrupts)


@app.entrypoint
async def invoke(payload: dict[str, Any], context) -> AsyncIterator[Event]:
    async for event in respond(context.session_id, payload):
        yield event


if __name__ == "__main__":
    app.run()
