# The agent

A prototype of the agent behind the Chat API: a [Strands](https://strandsagents.com)
agent on AgentCore Runtime, made with the
[AgentCore CLI](https://www.npmjs.com/package/@aws/agentcore). It shows how
the agent makes the API's components, how its output becomes the API's
stream events, and how the end user's answers reach it: human in the loop.

It runs on a scripted model by default, so it needs no AWS account and
answers the same way every time, on the same subjects as the mock API.

## Running it

You need Node.js, Python and [uv](https://docs.astral.sh/uv/), which
`mise install` at the root of the repo installs, and the AgentCore CLI:

```sh
npm install -g @aws/agentcore
```

From this folder, start the agent on localhost:8080:

```sh
agentcore dev
```

Then, in another terminal, chat with it from `app/chat`:

```sh
cd app/chat
uv run python scripts/chat.py
```

The script plays the API's part. It prints the stream as the API would
send it, and lets you respond to a question by typing an option's number.
It asks for the latest version unless you give one, as in
`uv run python scripts/chat.py 2026-12-01`.

Or invoke it with the CLI. The session id is the conversation's id, and
must be at least 33 characters, so use a UUID:

```sh
agentcore invoke --runtime chat --local --session-id 3f6c1a2e-8b4d-4e5f-9a7b-1c2d3e4f5a6b \
  --payload '{"version": "2027-06-01", "endUserId": "end-user", "userMessage": {"id": "0b7c2f3e-5a41-4d8e-9c6f-2e1a7b3d4c5f", "role": "user", "createdAt": "2026-12-12T10:00:00Z", "components": [{"id": "6c1e9a2b-3d4f-4e5a-8b7c-9d0e1f2a3b4c", "type": "textComponent", "content": [{"type": "plain", "text": "Email me a summary"}]}]}}'
```

To try the tools with a real model, put `CHAT_MODEL=bedrock` in
`agentcore/.env.local` and have AWS credentials with access to Amazon
Bedrock. `agentcore deploy` deploys the agent, with an AgentCore Memory
that keeps each conversation's agent between invocations.

## What the API sends and gets back

The API invokes the agent with the version the client asked for, and the
user message as the API stores it, response and all:

```text
{ "version": "2027-06-01", "endUserId": "…", "userMessage": { "id": "…", "role": "user", "components": […], "response": {…} } }
```

The agent only makes components the version has. It offers the model only
the tools for those components (`tools_for` in `tools.py`), so on
`2026-12-01` the model asks questions in its text, and doesn't offer to
send a summary, as there's no confirmation to ask with. The guardrail's
notice is sent as text. The version is set for each invocation, because a
conversation can move between versions when the end user updates their
app. A question already waiting can still be answered in text from any
version.

The agent streams the events that build the assistant message, and its
activity: `textComponentStarted`, `structuredComponent`, `activitySnapshot`
and so on, as JSON `{"event": …, "data": …}`, checked against the OpenAPI
document by the tests. The API adds what it owns: `invokeStarted`, then
`invokeSucceeded`, or `invokeFailed` when AgentCore ends the stream with an
error. `api_stream.py` does that part here.

The payload and every event are Pydantic models in `app/chat/models.py`,
named after the document's schemas. The entrypoint validates the payload
into one, and the tests check the JSON the models make against the
document.

## Human in the loop

The model makes components by calling tools (`tools.py`):

- **Tools that show a component**, such as `show_sources`, yield it and
  return straight away.
- **Tools that ask a question with options**, `ask_single_select` and
  `ask_multiple_select`, interrupt the agent with the component, and the
  invocation ends. The agent keeps the question waiting.
- **Tools that act for the end user**, such as `send_summary`, are guarded
  by the `Confirmations` hook, which interrupts before they run with a
  confirmation.

The next user message resumes the agent (`conversation.py`):

- A response answers the component it responds to.
- Text answers every question waiting, so the end user can always type
  instead of choosing, and a client on a version without the component can
  answer its fallback. Text that is exactly an option's label counts as
  choosing it, as in the mock API.
- A confirmation's tool runs only on a response that confirms, or on its
  confirm label typed exactly. Any other text cancels it, and the model is
  told what the end user wrote.

Strands' interrupt ids stay with the agent, in its state, mapped from the
component ids. The API only ever sees component ids.

Guiding questions take no response: `suggest_next` shows one and the turn
ends, and the end user's choice comes back as ordinary text.

## The scenarios

| Message                          | What happens                                                     |
| -------------------------------- | ---------------------------------------------------------------- |
| Tell me about Statutory Sick Pay | A search, shown as an activity, then text and sources            |
| Can I get Statutory Sick Pay?    | A single select, answered by a response or text                  |
| How do I claim sick pay?         | Text and a callout                                               |
| What help can I get?             | A multiple select                                                |
| Email me a summary               | A confirmation before the summary is sent                        |
| Show me a failure                | The model fails partway through the text                         |
| A National Insurance number      | The guardrail answers with a notice, and the model never sees it |
| Anything else                    | Text and a guiding question with these messages                  |

The scripted model is in `app/chat/model/`, and its scripts in
`model/scenarios.py`.

## Checks

From `app/chat`:

```sh
uv run pytest
uv run ruff check
uv run ruff format --check
```

## Not done yet

- It hasn't been deployed. `agentcore deploy`, and keeping a waiting
  question in AgentCore Memory between invocations, are untested.
- Components are sent whole. Streaming a tool's input as it's generated,
  as `structuredComponentStarted` and JSON Patch deltas, is the next step
  for long components.
- After a tool that shows a component, the model is called again, and
  usually says nothing more. Ending the turn there would save that call.
- The guardrail is a stand-in for one such as Amazon Bedrock Guardrails.
