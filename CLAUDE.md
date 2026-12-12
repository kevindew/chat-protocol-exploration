# CLAUDE.md

Guidance for coding agents (and their human colleagues) working in this
repository.

## What this repo is

An exploration of the Chat API with the AG-UI protocol taken out. It holds:

- `openapi/chat-api.yaml`: an OpenAPI 3.2 description of the API, the
  source of truth for everything else here. It's built from the schemas,
  defined with Zod in `src/schemas`, and the rest of the document, written
  in `openapi/document.yaml`
- a site, built with Astro, for presenting the API to colleagues: concepts,
  examples, a reference rendered by Scalar, and a mock of the API that
  requests can be run against
- `agent/`: a prototype of the agent, in Python with Strands, made and run
  with the AgentCore CLI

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
- Messages are made of **components**: `textComponent`,
  `structuredComponent` (with a `component` name, `data` and a `fallback`)
  and `unsupportedComponent`. Components never change once sent; responses
  to them are recorded in the assistant message's `responses`.
- A user message **invokes** the agent, and the stream follows that
  invocation (`invokeStarted`, `invokeSucceeded`, `invokeFailed`), as
  AgentCore names it. Don't call assistant messages replies.
- The API doesn't use AG-UI's terms (thread, run, turn, `RUN_STARTED` and
  so on). Flag any that creep in.

## The API document

- Change the document first, then the site and the mock to match. Change
  a schema in `src/schemas`, and anything else in `openapi/document.yaml`,
  then run `pnpm build:openapi`. Never edit `openapi/chat-api.yaml` by
  hand.
- Names are camelCase throughout: fields, `type` and `component` values,
  and event names, which are single words in the past tense
  (`invokeSucceeded`). HTTP headers are the exception, and stay kebab-case
  (`end-user-id`).
- Every example must be valid against its schema. `pnpm check:examples`
  checks them all, including each Server-Sent Event in a stream example,
  which Redocly doesn't check.
- Give stream examples as `serializedValue` text, the way they go over the
  wire, and JSON examples as `dataValue`.
- The message and stream examples are generated, from
  `scripts/examples.ts`. Other examples are written in
  `openapi/document.yaml` or, for a schema's own examples, in its
  definition.
- Prefer OpenAPI 3.2 features where they fit, such as `itemSchema` for
  streams. Where a tool doesn't support one yet, work around it in the site
  (as `src/lib/spec.ts` does for Scalar) or in the tool's config, with a
  comment saying why, rather than avoiding the feature in the document. Note
  each gap in the README's tooling notes.
- The stream builds the assistant message a component at a time: each
  component is sent whole, or started, changed by deltas (JSON Patch for
  structured data) and ended. Activities and metadata in the stream aren't
  part of the message, and the stream doesn't repeat the user message.

### Versions

The API is versioned by date, in the media type
(`application/vnd.chat+json; version=…`, `text/event-stream; version=…`),
because clients live in an app that end users don't always update.

- A client gets its version's shape for as long as the version is
  supported. Never change what a released version accepts or returns: add
  a new version instead. A `proposed` version isn't released, so it can
  still change.
- Without a version, as with plain `application/json`, the API uses the
  default version, which only moves when a version is retired.
- Declare each version in `x-api-versions`. Where a body differs between
  versions, give the operation a media type for each version. Use a media
  type without a version for a body that's the same in every version.
- Name schemas that differ by what they hold, never by date: `Display` for
  versions with components to read only, `Interactive` for versions with
  components the end user responds to, `Extended` for versions with
  components for particular tasks too. Share schemas that don't differ.
- A new structured component goes in the schemas, the component enum of
  its version's `structuredComponentStarted` event, `COMPONENT_SINCE` in
  `src/lib/versioned.ts`, the types and the site's renderer.
- Only components that show the answer take responses. A component that
  suggests what to say has the client send it as ordinary text.
- Design for extension. New kinds of input, events and components are
  added as new `type`s, and clients ignore event types they don't know.

## The site

- Generate what the site shows about the API from the document (examples,
  endpoints, versions) so it can't drift from it. The component demos are
  scripted in `src/demos` and checked against the document by a test.
- The look borrows from GOV.UK: Helvetica Neue and the GOV.UK colour
  palette. Don't name GOV.UK on the site or use its crown, logo or
  typeface (GDS Transport), as this isn't a GOV.UK service.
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

The agent in `agent/` is a Python project with its own tools: `uv` for
dependencies, `ruff` to lint and format, and `pytest`. Its runtime's code is
in `agent/app/chat`; run `uv run pytest`, `uv run ruff check` and
`uv run ruff format --check` there before committing a change to it. The
root's tools ignore it. Its events must stay valid against the document,
in each version, which its tests check, so change the agent with the
document. The version each component arrived in is in its
`components.py`.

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
