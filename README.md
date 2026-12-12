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

## Checking the document

```bash
pnpm test
```

This lints the document with Redocly and checks every example against its
schema, including the Server-Sent Event streams, which Redocly doesn't check.

## Tooling notes

Scalar renders OpenAPI 3.2 `itemSchema` streams and their `serializedValue`
examples, but doesn't yet follow `$ref`s to `components.mediaTypes`. The site
gives Scalar a copy of the document with those references inlined
(`/openapi.scalar.yaml`); `/openapi.yaml` is the document as written.
