# Chat protocol exploration

An exploration of the [Chat API](https://github.com/govuk-once/govuk-chat-v2/tree/main/services/chat-api)
with the AG-UI protocol taken out, described as an OpenAPI 3.2 document,
with a site to present it.

- [`openapi/chat-api.yaml`](openapi/chat-api.yaml): the OpenAPI 3.2 document.
- `src/`: the site, built with Astro as static files. The API reference is
  rendered with [Scalar](https://github.com/scalar/scalar).
- `src/mock/`: a mock of the API, run on its own. The site doesn't need it.
- [`agent/`](agent/README.md): a prototype of the agent behind the API, in
  Python with Strands, run with the AgentCore CLI.

## Running it

[mise](https://mise.jdx.dev) installs the versions of Node.js, pnpm,
Python and uv this repo uses:

```bash
mise install
pnpm install
pnpm start
```

Then open <http://localhost:4321>.

## The mock API

```bash
pnpm mock
```

This runs a mock of the API at <http://localhost:4010>, with conversations
kept in memory and a scripted agent in place of a model. It accepts any
bearer token, streams the assistant's messages as the real API would, and honours
the version asked for in `Accept` and `Content-Type`. It allows requests from any origin, so the reference's
"Test" button can send requests to it.

Its tests check every response and stream event it sends against the
document.

## Versions

The API is versioned by date, in the media type:
`application/vnd.chat+json; version=2027-06-01` for JSON and
`text/event-stream; version=2027-06-01` for streams, in `Accept` and
`Content-Type`. Plain `application/json` is the default version. One
document describes every version: where a body differs, the operation has a
media type for each version, with `Display`, `Interactive` and `Extended`
schemas, and a media type without a version is the same in every version.

- `2026-12-01`, the default: text messages, and assistant messages made of
  text and components to read, such as sources and callouts.
- `2027-03-01`, proposed: more components for the conversation, such as
  questions with options, confirmations, guardrail notices and guiding
  questions, and messages that respond to questions and confirmations.
- `2027-06-01`, proposed: components for particular tasks, such as a
  weather forecast, a booking or a chart.

An app on an older version gets a newer component as an unsupported
component, with its fallback text.

## Component demos

The site's Components section replays each of the AG-UI prototypes' 18
scenarios with this API. The demos are scripted conversations in
`src/demos/demos.ts`, and `src/demos/demos.test.ts` checks every event and
stored message against the document, in the demo's version and the
versions before it.

## The agent

[`agent/`](agent/README.md) prototypes the agent: how it makes the API's
components with tools, how its output becomes the API's stream events, and
how the end user's answers reach it, using Strands interrupts. It's a
Python project with its own tools, run with `agentcore dev`, and its tests
check its events against the document.

## Checking the document

```bash
pnpm check
```

This checks formatting, lints the code, type checks it and runs the unit
tests. It also lints the document with Redocly and checks every example against its
schema, including the Server-Sent Event streams, which Redocly doesn't check.
Each example is checked against its own media type's schema, so an example
can't use something its version doesn't have.

The message and stream examples are generated, so each stream and the
messages built from it agree. Change them in `scripts/generate-examples.ts`
and run:

```bash
pnpm generate:examples
```

`pnpm check` fails if the document's copy is out of date.

## Tooling notes

Scalar renders OpenAPI 3.2 `itemSchema` streams and their `serializedValue`
examples, but doesn't yet follow `$ref`s to `components.mediaTypes`. The site
gives Scalar the document with those references inlined
(`/openapi/reference.yaml`); `/openapi.yaml` is the document as written.
