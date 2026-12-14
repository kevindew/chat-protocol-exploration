# Chat protocol exploration

An exploration of the [Chat API](https://github.com/govuk-once/govuk-chat-v2/tree/main/services/chat-api)
with the AG-UI protocol taken out, named the Agentic Chat API, described as
an OpenAPI 3.2 document,
with a site to present it.

- [`openapi/chat-api.yaml`](openapi/chat-api.yaml): the OpenAPI 3.2 document,
  built from the schemas in `src/schemas`, defined with Zod, and the rest of
  the document in [`openapi/document.yaml`](openapi/document.yaml).
- `src/`: the site, built with Astro as static files. Its API reference is
  generated from the document for each version, and the Scalar API docs
  render the whole document with [Scalar](https://github.com/scalar/scalar).
  Its components page shows a demo conversation for each kind of data
  block, from `src/demos`, checked against its version's schemas.
- [`NOTES.md`](NOTES.md): what's decided but not done, what's still open,
  and what was taken out while the design settles.

## Running it

[mise](https://mise.jdx.dev) installs the versions of Node.js and pnpm this
repo uses:

```bash
mise install
pnpm install
pnpm start
```

Then open <http://localhost:4321/chat-protocol-exploration/>.

## Publishing

GitHub Actions runs `pnpm check` on each push and pull request, and
publishes the site to [GitHub Pages](https://kevindew.github.io/chat-protocol-exploration/)
on each push to `main`. The site is served under
`/chat-protocol-exploration`, Astro's `base`, so links within it go through
`sitePath` in `src/site/paths.ts`.

## Versions

The API is versioned by date, in the `api-version` header, such as
`api-version: 2026-12-01`. Without it, the API uses the default version,
`2026-12-01`, which changes in place while the design is changing.
`2027-03-01` is speculative, exploring what may come next.

## Checking the document

```bash
pnpm check
```

This checks formatting, lints the code, type checks it and runs the unit
tests. It also lints the document with Redocly and checks every example against its
schema, including the Server-Sent Event streams, which Redocly doesn't check.

The document is built, so change its schemas in `src/schemas` and the rest
of it in `openapi/document.yaml`, then run:

```bash
pnpm build:openapi
```

`pnpm check` fails if `openapi/chat-api.yaml` is out of date.

## Tooling notes

The site's own API reference follows `contentSchema`, so it lists the
fields of each event's `data`. [Redoc](https://github.com/Redocly/redoc) 3
also supports OpenAPI 3.2, but shows `data` as only a string, since it
doesn't read `contentSchema`.

Scalar renders OpenAPI 3.2 `itemSchema` streams and their `serializedValue`
examples, but doesn't yet follow `$ref`s to `components.mediaTypes`. The site
gives Scalar the document with those references inlined
(`/openapi/reference.yaml`); `/openapi.yaml` is the document as written.

OpenAPI can't tie a body to a header, so a body that differs between
versions is `anyOf` each version's schema, marked with `x-versions`. No
tool reads `x-versions`: Scalar and Redocly show the body as any of the
versions' schemas. The site's reference and `pnpm check:examples` use it to
pick each version's schema.

Zod turns the schemas into JSON Schema, but some of what it writes isn't
what an OpenAPI document wants. `scripts/build-openapi.ts` adds OpenAPI's
`discriminator` to discriminated unions, writes a stream event's `data`
as JSON text with a `contentSchema`, and leaves out the patterns Zod adds to
formats such as `uuid`.
