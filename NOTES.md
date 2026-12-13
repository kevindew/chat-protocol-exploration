# Notes

What's been decided but not done, what's still open, and what was taken out
to make the API quicker to change. Update this as the work happens.

## Changing the API

- Types are Zod schemas in `src/schemas`. Change them, then run
  `pnpm build:openapi`.
- Paths, responses, headers and hand-written examples are in
  `openapi/document.yaml`. Run `pnpm build:openapi` after changing it too.
- `openapi/chat-api.yaml`, the API reference, the overview's list of
  requests and the Scalar API docs are all generated from those, so they
  follow on their own.
- The home page (`src/pages/index.astro`) and the components page are
  partly prose. Check them when a change renames something they mention.
- `src/pages/philosophies.astro` records the principles the design follows.
  Check a change against them, and add to them when one is agreed.
- `pnpm check` checks it all.

## Decided, not done

### Components become blocks

Started. Blocks are in `src/schemas/blocks.ts`, and the kinds of data
block in `src/schemas/data-blocks.ts`. Which blocks a message can have
depends on the API version, so the unions are in a file for each version,
such as `src/schemas/v20261201/schemas.ts`. Every block extends an
unnamed base with a server-given `id`, and has a `type` of its own, the
discriminator of the version's union of blocks, such as
`BlocksV20261201`:

- **Text** (`textBlock`): `content` is an array of `TextContent`. Allowed
  in user and assistant messages.
- **Data** (`dataBlock`): structured data a client renders as a component,
  with a `dataBlockType`, `data`, and `fallbackContent`, the block as an
  array of `TextContent`, which can be empty. Allowed in assistant
  messages. `DataBlock` is an unnamed base that each kind extends with its
  `dataBlockType` and the shape of its `data`. Each version has a union of
  the kinds it supports on `dataBlockType`, such as `DataBlocksV20261201`:
  - `guardrailTriggered`: `data` is `{ content }`, an array of
    `TextContent` saying what to tell the end user.
  - `outOfScopeWarning`: `data` is `{ content }`, as for
    `guardrailTriggered`.
  - `sourcesSummary`: `data` is `{ sources }`, an array of `{ url, title }`.
- **Fallback** (`fallbackBlock`): text the server sends in place of a
  block whose data isn't suitable for the client's version. `content` is
  an array of `TextContent`, and `reason` says why the server made it.
  Allowed in assistant messages.

User and assistant messages carry `blocks` in place of `components`.
Neither holds responses any more: the user message's `response` and the
assistant message's `responses` are gone, with the legacy response
schemas. User messages have text blocks, and from 2027-03-01 a text
response block for a response.

Still to do, each as a block with a `type` of its own:

- **Kinds of data block**: each of the other structured components becomes
  a kind of data block, or is dropped, with its text version as
  `fallbackContent`. The components were removed with the events that
  streamed them: they're in `src/schemas/legacy/components.ts` at commit
  ae78e7f.

The agent is invoked with the client's API version, and only has the
tools for the kinds of data block that version has. So it never makes
a block the client can't take, and a stream never needs a fallback
block in place of one.

A conversation can still be read by a client on an older version than
the one it was written for, such as an end user with the app on two
devices. Then the API gives that client a fallback block in place of
any kind of data block its version doesn't have, with the block's
`fallbackContent`, and a `reason` such as `singleSelect dataBlockType not
available in version 2026-12-01`. The reason is free text, for people
debugging rather than for clients to act on.

The stream builds blocks, in `src/schemas/events.ts`. Every event's `data`
has a `type`, the same as the SSE `event` name, and every name ends in
`Event`, to tell events apart from the objects they carry (a whole-block
event would otherwise share the name `textBlock` with the block). Text and
data blocks are each sent whole (`textBlockEvent`, `dataBlockEvent`) or
streamed: started, changed by deltas and ended, named by `blockId`. The
events that carry a data block, and the union of events, are versioned,
such as `DataBlockStartedEventV20261201`.

The invocation events are kept small: `invokeStartedEvent` has only an
`invokeId`, which comes from the agent, `invokeSucceededEvent` has nothing, and `invokeFailedEvent`
has an optional `reason` and optional `content`, text to show the end
user. `dataBlockSnapshotEvent` was dropped for simplicity, and activity
and metadata events for now.

### Input components in 2027-03-01

Responding to components is what the speculative version 2027-03-01
explores, with `singleSelect`, `multipleSelect` and `confirmation`.
Decided:

- Three kinds of data block take a response: `singleSelect`,
  `multipleSelect` and `confirmation`, based on the legacy components
  at commit ae78e7f. They're ordinary kinds of data block, so a client
  on 2026-12-01 shows their `fallbackContent`, and the end user answers
  by typing.
- A response is a `ResponseInput` whose `responseInputType` is the
  `dataBlockType` of the block it answers, with that block's id as a
  top-level `blockId`. Each kind has its own schema for `data`, such as
  `{ optionId }` for a single select.
- The API stores a response as a user message with a
  `textResponseBlock`: text saying what the end user chose, with the
  `blockId` of the block it answers. It doesn't keep the response's
  `data`.
- Only blocks on the conversation's latest assistant message take a
  response, or the API returns `409 Conflict`. A block takes one
  response, and a message is text or a response, never both. A
  response the block can't take, such as one of another kind or with an
  option the block doesn't have, or an exclusive option with others,
  gets `422 Unprocessable Content`.
- The agent gets a response as text, as if the end user had typed it.
  It makes an input component with a tool that returns straight away,
  saying the component was shown, so the invocation ends as usual and
  the answer comes as the next message. Tools whose result comes from
  the end user are kept for interrupts, which come later.
- A confirmation before the agent acts should be an interrupt: the
  agent pauses until the end user answers, and gets the answer as the
  paused tool's result. Until interrupts are designed it works like the
  selects, marked with a `TODO:` in `src/schemas/data-blocks.ts`.

## Open questions

- **Feedback and metadata in the stream**, to sort out later. With
  activity and metadata dropped, and the invocation events slimmed, a
  stream doesn't give the assistant message's id, its `feedbackUrl` or its
  times, or what the agent is doing.
- **Sending again safely.** Message inputs have an optional
  `idempotencyKey`. Not yet decided: what the API returns when
  a key is sent again, and how long it keeps keys.
- **Showing which option was chosen.** A `textResponseBlock` only holds
  text, for the user message. To show the choice on the component, such
  as when the conversation is opened again, the assistant message will
  need state that can be added to after it's sent. Not yet decided how.
- **State.** Nothing is stored beyond the messages. AG-UI's shared state has
  no counterpart yet.

## Taken out while the design settles

All of it is at the `before-simplify` tag. Restore a path with
`git checkout before-simplify -- <path>`, then bring it up to date with the
API as it is by then.

- **The mock API**, `src/mock`: run with `pnpm mock`, with tests that checked
  every response against the document.
- **The prototype agent**, `agent/`: Python with Strands, run with the
  AgentCore CLI, and the mise setup for Python and uv it needed
  (`.python-version`, `.tool-versions`, and `UV_PYTHON_PREFERENCE` in
  `mise.toml`).
- **The component demos**, `src/demos` and `src/pages/components`: the
  AG-UI prototypes' scenarios, done with this API, with a replay of each
  stream in the browser. The components page has since come back with a
  demo for each kind of data block, without the replay or the scenarios.
- **Generated examples**, `scripts/examples.ts`: messages and streams built
  from scripted events, with the stream builder (`src/lib/exchange.ts`) and
  JSON Patch (`src/lib/json-patch.ts`) they used.
- **Three versions**: `2026-12-01`, `2027-03-01` and `2027-06-01`, with
  `Display`, `Interactive` and `Extended` schemas, and the code that gave a
  message or stream in an older version's shape (`src/lib/versioned.ts`).
- **The site's examples**: the stream replay, the conversation previews and
  the renderer behind them (`src/site/render.ts`), and the examples on the
  concept pages.
- **The concept pages**, `src/pages/concepts`: prose on conversations,
  blocks, streaming, versions, messages from the end user, and how the
  design got here from AG-UI. The home page took their place.
- **Hand-written types**, `src/lib/api-types.ts`, inferred from the schemas.
  Code that needs a type can use `z.infer` on a schema instead.
