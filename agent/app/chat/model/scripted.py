"""A model that follows scripts instead of thinking, so the agent can run
without an AWS account and answers the same way every time.

It streams what model/scenarios.py says to: text a few words at a time, and
tool calls, as Amazon Bedrock streams them.
"""

import json
import re
import uuid
from collections.abc import AsyncIterator
from typing import Any

from strands.models import Model
from strands.types.content import Messages
from strands.types.streaming import StreamEvent

from model.scenarios import Reply, reply_to


def _chunks(text: str) -> list[str]:
    return re.findall(r"(?:\S+\s*){1,3}|\s+", text)


class ScriptedModel(Model):
    def update_config(self, **model_config: Any) -> None:
        pass

    def get_config(self) -> Any:
        return {}

    def structured_output(self, output_model, prompt, system_prompt=None, **kwargs):
        raise NotImplementedError("The scripted model doesn't do structured output")

    async def stream(
        self, messages: Messages, tool_specs=None, system_prompt=None, **kwargs: Any
    ) -> AsyncIterator[StreamEvent]:
        reply = reply_to(messages, {spec["name"] for spec in tool_specs or []})
        yield {"messageStart": {"role": "assistant"}}
        async for event in self._content(reply):
            yield event
        yield {"messageStop": {"stopReason": "tool_use" if reply.tools else "end_turn"}}

    async def _content(self, reply: Reply) -> AsyncIterator[StreamEvent]:
        if reply.text:
            sent = 0
            for chunk in _chunks(reply.text):
                if reply.fail_after is not None and sent >= reply.fail_after:
                    raise RuntimeError("The scripted model failed, as its script says")
                yield {"contentBlockDelta": {"delta": {"text": chunk}}}
                sent += len(chunk)
            yield {"contentBlockStop": {}}
        for name, tool_input in reply.tools:
            tool_use_id = f"tooluse_{uuid.uuid4().hex}"
            yield {"contentBlockStart": {"start": {"toolUse": {"toolUseId": tool_use_id, "name": name}}}}
            yield {"contentBlockDelta": {"delta": {"toolUse": {"input": json.dumps(tool_input)}}}}
            yield {"contentBlockStop": {}}
