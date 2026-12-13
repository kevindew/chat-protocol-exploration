# Notes

What's been decided but not done, what's still open, and what was taken out
to make the API quicker to change. Update this as the work happens.

## Changing the API

- Types are Zod schemas in `src/schemas`. Change them, then run
  `pnpm build:openapi`.
- Schemas not yet migrated to the API's current shapes and terms are in
  `src/schemas/legacy`: components, which become blocks, and the events
  that stream components. Move a schema out
  of `legacy` once it's migrated.
- Paths, responses, headers and hand-written examples are in
  `openapi/document.yaml`. Run `pnpm build:openapi` after changing it too.
- `openapi/chat-api.yaml`, the objects page, the overview's list of requests
  and the reference are all generated from those, so they follow on their own.
- The concept pages in `src/pages/concepts` are prose. Check them when a
  change renames something they mention.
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
  - `guardrailTriggered`: `data` is an empty object.
  - `outOfScopeWarning`: `data` is an empty object.
  - `sourcesSummary`: `data` is `{ sources }`, an array of `{ url, title }`.
- **Fallback** (`fallbackBlock`): text the server sends in place of a
  block whose data isn't suitable for the client's version. `content` is
  an array of `TextContent`, and `reason` says why the server made it.
  Allowed in assistant messages.

User and assistant messages carry `blocks` in place of `components`.
Neither holds responses any more: the user message's `response` and the
assistant message's `responses` are gone, with the legacy response
schemas. User messages only have text blocks.

Still to do, each as a block with a `type` of its own:

- **Kinds of data block**: each of the other structured components becomes
  a kind of data block, or is dropped, with its text version as
  `fallbackContent`.
- **Events**: the stream still builds components. Its events become events
  for blocks, and `componentId` becomes `blockId`. Decided: every event's
  data has a `type`, and every event's name ends in `Event`, such as
  `textBlockDeltaEvent`, to tell events apart from other types (a
  whole-block event would otherwise share the name `textBlock` with the
  block). The SSE `event` name and the data's `type` are always the same.
  The draft list, before the suffix:
  - invocation: `invokeStarted`, `invokeSucceeded`, `invokeFailed`
  - text blocks: `textBlockStarted`, `textBlockDelta`, `textBlockEnded`,
    `textBlock`
  - data blocks: `dataBlockStarted`, `dataBlockDelta`, `dataBlockSnapshot`,
    `dataBlockEnded`, `dataBlock`, with `dataBlockType` in the started
    event and `fallbackContentDelta` in the delta
  - fallback blocks: `fallbackBlockStarted`, `fallbackBlockDelta`,
    `fallbackBlockEnded`, `fallbackBlock`, with `reason` in the started
    event
  - `activitySnapshot`, `activityDelta` and `metadata`, as now

  Events that carry a data block, and the union of events, are versioned,
  such as `DataBlockStartedEventV20261201`. Not yet decided: whether to
  keep the whole-block events, whether fallback blocks stream, whether to
  keep `dataBlockSnapshot`, and whether activity and metadata move to
  `activityType` and `metadataType`.

- The legacy components, and the concept page's section on them, go once
  nothing uses them.

## Open questions

- **The shape of responses.** A sketch:

  ```text
  type="response"
  responseType=string
  id=uuid
  data=json object
  ```

  `responseType` would be the discriminator. Not yet decided: whether `id`
  is the response's own id, where the id of the block it answers goes
  (perhaps a top-level `blockId`), and whether `responseType` names the kind
  of block it answers (`singleSelect`, `multipleSelect`, `confirmation`).

- **Blocks a client's version doesn't have.** Either the API rewrites them
  as fallback blocks, which means each version's schemas list exactly the
  blocks it has, or it sends them unchanged and clients show the
  `fallbackContent` of any `dataBlockType` they don't know.
- **Sending again safely.** `CreateConversation` and message inputs have
  an optional `idempotencyKey`. Not yet decided: what the API returns when
  a key is sent again, and how long it keeps keys.
- **Responding to components.** `ResponseInput` is a speculative
  placeholder: `type` is `responseInput`, with a `responseInputType` and
  `data` that can be anything. Each component that takes a response is
  expected to get its own schema, discriminated by `responseInputType`,
  with its `data` validated. Not yet decided: how a response says which
  block it answers, and how it's recorded and read back.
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
  AG-UI prototypes' scenarios, done with this API.
- **Generated examples**, `scripts/examples.ts`: messages and streams built
  from scripted events, with the stream builder (`src/lib/exchange.ts`) and
  JSON Patch (`src/lib/json-patch.ts`) they used.
- **Three versions**: `2026-12-01`, `2027-03-01` and `2027-06-01`, with
  `Display`, `Interactive` and `Extended` schemas, and the code that gave a
  message or stream in an older version's shape (`src/lib/versioned.ts`).
- **The site's examples**: the stream replay, the conversation previews and
  the renderer behind them (`src/site/render.ts`), and the examples on the
  concept pages.
- **Hand-written types**, `src/lib/api-types.ts`, inferred from the schemas.
  Code that needs a type can use `z.infer` on a schema instead.
