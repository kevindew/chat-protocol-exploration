"""A conversation's agent, and how a user message becomes its prompt.

The API invokes the agent with the user message it stores. When the agent
is waiting for an answer, the message resumes it: a response answers the
component it responds to, and text answers every question waiting, so the
end user can always type instead of choosing.
"""

import os
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

from bedrock_agentcore.memory.integrations.strands.config import AgentCoreMemoryConfig
from bedrock_agentcore.memory.integrations.strands.session_manager import AgentCoreMemorySessionManager
from strands import Agent
from strands.interrupt import Interrupt

from model.load import load_model
from tools import TOOLS, Confirmations

PENDING = "pendingComponents"
"""Agent state: the id of each component waiting for an answer, mapped to its interrupt's id."""

SYSTEM_PROMPT = (
    "You are a prototype assistant for trying out a chat API's components. "
    "Answer briefly, and use the tools to show components and to ask questions."
)
"""A placeholder for trying a real model, not a prompt for production."""


@dataclass
class Conversation:
    agent: Agent
    sessions: AgentCoreMemorySessionManager | None


def _session_manager(session_id: str, end_user_id: str) -> AgentCoreMemorySessionManager | None:
    """Saves the agent, waiting questions included, to AgentCore Memory when
    deployed. Locally there's no memory, and the agent lives in the process."""
    memory_id = os.getenv("MEMORY_CONVERSATIONS_ID")
    if not memory_id:
        return None
    return AgentCoreMemorySessionManager(
        AgentCoreMemoryConfig(memory_id=memory_id, session_id=session_id, actor_id=end_user_id),
        os.getenv("AWS_REGION"),
    )


@lru_cache(maxsize=128)
def conversation(session_id: str, end_user_id: str) -> Conversation:
    sessions = _session_manager(session_id, end_user_id)
    agent = Agent(
        model=load_model(),
        system_prompt=SYSTEM_PROMPT,
        tools=TOOLS,
        hooks=[Confirmations()],
        session_manager=sessions,
        callback_handler=None,
    )
    return Conversation(agent, sessions)


def text_of(user_message: dict[str, Any]) -> str:
    return "".join(content["text"] for component in user_message["components"] for content in component["content"])


def prompt_for(agent: Agent, user_message: dict[str, Any]) -> str | list[dict[str, Any]]:
    text = text_of(user_message)
    pending: dict[str, str] = agent.state.get(PENDING) or {}
    if not pending:
        return text
    response = user_message.get("response")
    return [
        {
            "interruptResponse": {
                "interruptId": interrupt_id,
                "response": response["data"]
                if response and response["componentId"] == component_id
                else {"text": text},
            }
        }
        for component_id, interrupt_id in pending.items()
    ]


def remember_questions(conversation: Conversation, interrupts: list[Interrupt]) -> None:
    """Keeps the questions waiting, so the next message can answer them.

    The interrupt ids are Strands' own, so they stay with the agent and
    never reach the API, which knows only the component ids.
    """
    conversation.agent.state.set(PENDING, {i.reason["id"]: i.id for i in interrupts})
    if conversation.sessions:
        # The session manager saves the agent when the invocation ends, so
        # state set afterwards needs saving here.
        conversation.sessions.sync_agent(conversation.agent)
