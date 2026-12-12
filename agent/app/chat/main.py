"""The chat agent, run by AgentCore Runtime.

The API invokes it with a JSON payload:

    {"version": "2027-06-01", "endUserId": "...", "userMessage": {...}}

`version` is the API version the client asked for, and the agent only
makes components that version has. `userMessage` is the user message as
the API stores it, response and all.

The AgentCore session id is the conversation's id. The agent streams the
API's events for the assistant message (see stream.py).
"""

from collections.abc import AsyncIterator
from typing import Any

from bedrock_agentcore.runtime import BedrockAgentCoreApp

import guardrail
from conversation import conversation, offer_tools, prompt_for, remember_questions
from models import AgentEvent, InvocationPayload
from stream import ApiStream

app = BedrockAgentCoreApp()


async def respond(session_id: str, payload: InvocationPayload) -> AsyncIterator[AgentEvent]:
    version, user_message = payload.version, payload.user_message
    caught = guardrail.check(user_message.text, version)
    if caught:
        for event in caught:
            yield event
        return

    chat = conversation(session_id, payload.end_user_id)
    offer_tools(chat.agent, version)
    stream = ApiStream()
    async for event in stream.convert(chat.agent.stream_async(prompt_for(chat.agent, user_message))):
        yield event
    remember_questions(chat, stream.interrupts)


@app.entrypoint
async def invoke(payload: dict[str, Any], context) -> AsyncIterator[dict[str, Any]]:
    async for event in respond(context.session_id, InvocationPayload.model_validate(payload)):
        yield event.to_json()


if __name__ == "__main__":
    app.run()
