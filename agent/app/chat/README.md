# The chat runtime

The agent's code, run by AgentCore Runtime. See [the agent's README](../../README.md)
for how to run it and how it works.

- `main.py`: the entrypoint
- `conversation.py`: a conversation's agent, and how a user message becomes its prompt
- `tools.py`: the tools that make components, and the confirmation hook
- `models.py`: the API's messages and events as Pydantic models
- `components.py`: the structured components the agent makes, with their fallbacks
- `stream.py`: turns the agent's stream into the API's events
- `guardrail.py`: a stand-in guardrail
- `model/`: the scripted model and its scenarios
- `api_stream.py` and `scripts/chat.py`: the API's part, for trying the agent
- `tests/`: the scenarios, checked against the OpenAPI document
