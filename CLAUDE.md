# CLAUDE.md

Guidance for coding agents (and their human colleagues) working in this
repository.

## What this repo is

An exploration of the Chat API with the AG-UI protocol taken out, named the
Agentic Chat API, with its paths under `/agentic-chat`. It holds:

- `openapi/chat-api.yaml`: an OpenAPI 3.2 description of the API, the
  source of truth for everything else here. It's built from the schemas,
  defined with Zod in `src/schemas`, and the rest of the document, written
  in `openapi/document.yaml`
- a site, built with Astro, for presenting the API to colleagues: a home
  page with the key ideas and scope, a demo of each component, an API
  reference generated from the document for each version, Scalar's
  rendering of the document, and the decisions behind the design
- `NOTES.md`: changes decided but not made yet, open questions, and what
  was taken out to make the API quicker to change. Read it before changing
  the API, and keep it up to date

It's for exploring and explaining a design, not for running in production,
but the work should still be production quality: readable, consistent and
checked.

The real service lives in
[govuk-once/govuk-chat-v2](https://github.com/govuk-once/govuk-chat-v2/tree/main/services/chat-api).
Follow its conventions unless this file says otherwise, and check it for
precedent before inventing something new.

## Terminology

- A **conversation** is made of **user messages** and **assistant
  messages**. Don't call them questions and answers: an assistant message
  can be a question back to the user.
- The **end user** is the person using the app, identified by the
  `end-user-id` header. The **client** is the app calling the API on their
  behalf, identified by its access token.
- Messages are made of **blocks**, each with a server-given `id` and a
  `type` of its own: `textBlock`; `dataBlock` for structured data a client
  renders as a component, with a `dataBlockType` and `fallbackContent`;
  and `fallbackBlock`, text in place of a block that isn't suitable for the
  client's version, with a `reason`. Blocks never change once sent. A data
  block is rendered as a **component**, but the API's objects are blocks.
- A user message **invokes** the agent, and the stream follows that
  invocation (`invokeStartedEvent`, `invokeSucceededEvent`,
  `invokeFailedEvent`), as
  AgentCore names it. Don't call assistant messages replies.
- The API doesn't use AG-UI's terms (thread, run, turn, `RUN_STARTED` and
  so on). Flag any that creep in.

## The API document

- Change the document first, then the site to match. Change
  a schema in `src/schemas`, and anything else in `openapi/document.yaml`,
  then run `pnpm build:openapi`. Never edit `openapi/chat-api.yaml` by
  hand.
- Names are camelCase throughout: fields, `type` values and event names.
  An event's name ends in `Event` (`invokeSucceededEvent`), and its `data`
  has a `type` of the same name. HTTP headers are the exception, and stay
  kebab-case (`end-user-id`).
- Every example must be valid against its schema. `pnpm check:examples`
  checks them all, including each Server-Sent Event in a stream example,
  which Redocly doesn't check.
- Give stream examples as `serializedValue` text, the way they go over the
  wire, and JSON examples as `dataValue`.
- Examples are written in `openapi/document.yaml` or, for a schema's own
  examples, in its definition.
- Prefer OpenAPI 3.2 features where they fit, such as `itemSchema` for
  streams. Where a tool doesn't support one yet, work around it in the site
  (as `src/lib/spec.ts` does for Scalar) or in the tool's config, with a
  comment saying why, rather than avoiding the feature in the document. Note
  each gap in the README's tooling notes.
- The stream builds the assistant message a block at a time: each block
  is sent whole, or started, changed by deltas (JSON Patch for a data
  block's `data`) and ended. The stream doesn't repeat the user message.

### Versions

The API is versioned by date, in the media type
(`application/vnd.agentic-chat+json; version=…`, `text/event-stream; version=…`),
because clients live in an app that end users don't always update.

- Versions are declared in `x-api-versions`. While the design is changing,
  `2026-12-01`, the default, changes in place. `2027-03-01` is
  speculative: it explores input components, and so far differs only in
  accepting a `ResponseInput` (`src/schemas/v20270301/schemas.ts`). It
  reuses 2026-12-01's schemas for everything else. Once a version is released, never
  change what it accepts or returns: add a new version instead.
- Every request body and successful response has a media type for each
  version, even where they point to the same schemas, so a versioned
  `Accept` always matches. Write a body shared by every version once, in
  `components.mediaTypes`, and refer to it from each version's media type.
  Every body also has a plain media type, `application/json` or
  `text/event-stream`, pointing to the default version's body, so move
  those when the default moves.
  Errors are plain `application/json`, in every version.
- Without a version, as with plain `application/json`, the API uses the
  default version, which only moves when a version is retired.
- A new kind of data block goes in `src/schemas/data-blocks.ts`, extending
  `DataBlock`, and in the union of each version that has it, such as
  `DataBlocksV20261201`. The version's stream events take their kinds from
  that union.
- Only components that show the answer take responses. A component that
  suggests what to say has the client send it as ordinary text.
- Design for extension. New kinds of input, events and blocks are
  added as new `type`s, and clients ignore event types they don't know.

## The site

- Generate what the site shows about the API from the document (endpoints,
  objects, versions) so it can't drift from it. The home page's prose
  links to the API reference for fields. The API reference
  (`src/site/reference.ts`) lets a reader drill into each body's objects
  with `details` elements, rather than listing objects separately.
- The look borrows from GOV.UK: Helvetica Neue and the GOV.UK colour
  palette. The site can say the API is for GOV.UK, but don't brand it as
  GOV.UK: no crown, logo or typeface (GDS Transport), as this isn't a
  GOV.UK service.
- Write content in plain English, in the style of the GOV.UK content
  guidelines: short sentences, active voice, and no jargon a reader would
  have to look up.

## Conventions

### Tooling

- `pnpm` manages dependencies.
- TypeScript, run directly by Node with no build step except the site's.
  Use `tsc` only to check types.
- `prettier` formats and `eslint` lints. Don't change their config or
  disable rules for taste.
- Run `pnpm check` before committing. It's what a reviewer would run:
  formatting, linting, type checking, the document's checks and the tests.

### Code

Keep code as simple as the problem allows:

- Keep functions and modules small and focused, and keep the flow visible:
  compose small, named steps in one place rather than a chain where each
  function calls the next.
- Name things for what they are or do, in the domain's terms.
- Don't duplicate code more than twice. Search for an existing helper
  before writing one.
- Build for what's needed now, not for cases that don't happen yet.
- Prefer self-documenting code to comments. Use a comment where code is
  cryptic or to explain a decision the code can't express, and mark
  temporary code with a `TODO:` saying what removes it.
- Prefer precise types to documentation.

### Tests

- Tests sit beside the code they cover as `thing.test.ts`, run by vitest.
- Cover the logic paths: branches, boundaries and error handling. Don't
  assert incidental detail such as exact wording.
- Only test cases the code handles, stay inside the unit under test, and
  update or delete tests when behaviour changes rather than adding more
  alongside. Think hard before adding a test: LLMs tend to write too many.

### Git

Git history is the primary documentation, so a `git blame` on any line
should lead to a commit that explains it.

- Commit as you go, and push to `main`.
- Write [Tim Pope style](https://tbaggery.com/2008/04/19/a-note-about-git-commit-messages.html)
  messages: a capitalised, imperative subject of about 50 characters, a
  blank line, then a body wrapped at about 72.
- Explain why, not what. Open with the problem the commit solves, in plain
  sentences, then record only what a future reader would question, such as
  a surprising decision or a rejected alternative. If you don't know why a
  change is being made, ask.
- Keep commits atomic. Put refactors and scaffolding in their own commits,
  ahead of the change that needs them. A body explaining several separate
  parts of the diff is a sign the commit should be split.

### Working in the open

Everything here may become public. Never commit secrets, and don't write
or commit production prompts.
