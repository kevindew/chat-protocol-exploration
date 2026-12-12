# Chat protocol exploration

An exploration of the [Chat API](https://github.com/govuk-once/govuk-chat-v2/tree/main/services/chat-api)
with the AG-UI protocol taken out, described as an OpenAPI 3.2 document,
with a site to present it.

- [`openapi/chat-api.yaml`](openapi/chat-api.yaml): the OpenAPI 3.2 document.
- `src/`: the site, built with Astro. The API reference is rendered with
  [Scalar](https://github.com/scalar/scalar).

## Running it

```bash
pnpm install
pnpm start
```

Then open <http://localhost:4321>.

## Versions

The API is versioned by date, with a `chat-api-version` header. The
document describes every version: anything a version added is marked
`x-since-version`, and `src/lib/versions.ts` derives each version's own
document by leaving out what came later.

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
