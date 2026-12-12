# Chat protocol exploration

An exploration of the [Chat API](https://github.com/govuk-once/govuk-chat-v2/tree/main/services/chat-api)
with the AG-UI protocol taken out, described as an OpenAPI 3.2 document,
with a site to present it.

- [`openapi/chat-api.yaml`](openapi/chat-api.yaml): the OpenAPI 3.2 document.
- `src/`: the site, built with Astro as static files. The API reference is
  rendered with [Scalar](https://github.com/scalar/scalar).
- `src/mock/`: a mock of the API, run on its own. The site doesn't need it.

## Running it

```bash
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
bearer token, streams replies as the real API would, and honours
`chat-api-version`. It allows requests from any origin, so the reference's
"Test" button can send requests to it.

Its tests check every response and stream event it sends against the
document.

## Versions

The API is versioned by date, with a `chat-api-version` header. The
document describes every version: anything a version added is marked
`x-since-version`, and `src/lib/versions.ts` derives each version's own
document by leaving out what came later.

- `2026-12-01`, the default: text messages, and replies with components to
  read, such as sources and callouts.
- `2027-03-01`, proposed: interactive components, such as questions with
  options and confirmations, and messages that respond to them. Older
  versions get these written into the reply's text.

## Checking the document

```bash
pnpm check
```

This checks formatting, lints the code, type checks it and runs the unit
tests. It also lints the document with Redocly and checks every example against its
schema, including the Server-Sent Event streams, which Redocly doesn't check.
It checks the examples in each version's document too, so an example can't
use something its version doesn't have.

## Tooling notes

Scalar renders OpenAPI 3.2 `itemSchema` streams and their `serializedValue`
examples, but doesn't yet follow `$ref`s to `components.mediaTypes`. The site
gives Scalar a copy of the document with those references inlined
(`/openapi.scalar.yaml`); `/openapi.yaml` is the document as written.

Redocly doesn't apply a discriminator's `defaultMapping` (also new in 3.2)
when it checks examples, so it rejects a text message sent without its
optional `type`. `.redocly.lint-ignore.yaml` skips that one example, which
the example check covers.
