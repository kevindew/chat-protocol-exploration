// Checks every example in the OpenAPI document against its schema, in the
// full document and in each API version's document.
//
// Redocly checks JSON examples, but not the Server-Sent Event streams, which
// are given as `serializedValue` text. This parses each stream as the
// `text/event-stream` format, checks every event against the media type's
// `itemSchema`, checks each event's JSON `data` against its `contentSchema`,
// and checks the events come in the order the API promises.
//
// Checking each version's document as well catches an example that uses
// something its version doesn't have, such as a component in an example a
// 2026-12-01 client would be sent.
import type { ErrorObject } from 'ajv';
import { parseEventStream } from '../src/lib/event-stream.ts';
import type { StreamEvent } from '../src/lib/api-types.ts';
import { streamOrderProblems } from '../src/lib/exchange.ts';
import { loadSpec } from '../src/lib/spec.ts';
import {
  createSpecValidator,
  describeErrors,
} from '../src/lib/spec-validator.ts';
import {
  apiVersions,
  lookup,
  specForVersion,
  type OpenApiDocument,
} from '../src/lib/versions.ts';

type Ref = { $ref: string };
type Example = { dataValue?: unknown; serializedValue?: string };
type MediaType = {
  schema?: Ref | object;
  itemSchema?: Ref;
  examples?: Record<string, Example | Ref>;
};
type Response = { content?: Record<string, MediaType | Ref> };
type Operation = {
  requestBody?: { content?: Record<string, MediaType | Ref> };
  responses?: Record<string, Response | Ref>;
};

const escape = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');
const isRef = (node: unknown): node is Ref =>
  typeof (node as Ref | undefined)?.$ref === 'string';

function checkSpec(spec: OpenApiDocument, label: string) {
  const { validate, validateStreamEvent } = createSpecValidator(spec);
  const problems: string[] = [];
  let checked = 0;

  const resolve = <T>(node: T | Ref): T => {
    if (!isRef(node)) return node;
    const target = lookup(spec, node.$ref);
    if (target === undefined) throw new Error(`${label}: no ${node.$ref}`);
    return resolve(target as T | Ref);
  };
  const fail = (where: string, message: string) =>
    problems.push(`[${label}] ${where}: ${message}`);
  const report = (where: string, errors: ErrorObject[]) => {
    if (errors.length > 0) fail(where, describeErrors(errors));
  };

  const checkEventStream = (where: string, text: string) => {
    const events = parseEventStream(text);
    if (events.length === 0) fail(where, 'no events');
    events.forEach((event, index) => {
      checked += 1;
      report(
        `${where} event ${index + 1} (${event.event})`,
        validateStreamEvent(event),
      );
    });
    const parsed = events.map(
      (e) => ({ event: e.event, data: JSON.parse(e.data) }) as StreamEvent,
    );
    for (const problem of streamOrderProblems(parsed)) {
      fail(where, problem);
    }
  };

  const checkMediaType = (
    where: string,
    mediaTypeOrRef: MediaType | Ref,
    pointer: string,
  ) => {
    const mediaType = resolve(mediaTypeOrRef);
    for (const [name, exampleOrRef] of Object.entries(
      mediaType.examples ?? {},
    )) {
      const example = resolve(exampleOrRef);
      const at = `${where} example "${name}"`;
      if (mediaType.itemSchema) {
        if (typeof example.serializedValue !== 'string') {
          fail(at, 'a stream example needs a serializedValue');
        } else {
          checkEventStream(at, example.serializedValue);
        }
      } else if (mediaType.schema) {
        checked += 1;
        const schemaPointer = isRef(mediaType.schema)
          ? mediaType.schema.$ref.slice(1)
          : `${pointer}/schema`;
        report(at, validate(schemaPointer, example.dataValue));
      }
    }
  };

  // Examples given on schemas themselves, with JSON Schema's `examples`.
  const schemas = (spec.components as { schemas: Record<string, object> })
    .schemas;
  for (const [name, schema] of Object.entries(schemas)) {
    const examples = (schema as { examples?: unknown[] }).examples ?? [];
    examples.forEach((example, index) => {
      checked += 1;
      report(
        `schema ${name} example ${index + 1}`,
        validate(`/components/schemas/${escape(name)}`, example),
      );
    });
  }

  const paths = spec.paths as Record<string, Record<string, Operation>>;
  for (const [path, pathItem] of Object.entries(paths)) {
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!operation?.responses) continue;
      const name = `${method.toUpperCase()} ${path}`;
      const base = `/paths/${escape(path)}/${method}`;
      for (const [type, mediaType] of Object.entries(
        operation.requestBody?.content ?? {},
      )) {
        checkMediaType(
          `${name} request ${type}`,
          mediaType,
          `${base}/requestBody/content/${escape(type)}`,
        );
      }
      for (const [status, responseOrRef] of Object.entries(
        operation.responses,
      )) {
        const responseBase = isRef(responseOrRef)
          ? responseOrRef.$ref.slice(1)
          : `${base}/responses/${status}`;
        const content = resolve(responseOrRef).content ?? {};
        for (const [type, mediaType] of Object.entries(content)) {
          checkMediaType(
            `${name} ${status} ${type}`,
            mediaType,
            `${responseBase}/content/${escape(type)}`,
          );
        }
      }
    }
  }
  return { label, problems, checked };
}

const fullSpec = loadSpec();
const results = [
  checkSpec(fullSpec, 'all versions'),
  ...apiVersions(fullSpec).map(({ version }) =>
    checkSpec(specForVersion(fullSpec, version), version),
  ),
];

const problems = results.flatMap((r) => r.problems);
if (problems.length > 0) {
  console.error(problems.join('\n\n'));
  console.error(`\n${problems.length} problem(s) in the examples.`);
  process.exit(1);
}
for (const { label, checked } of results) {
  console.log(`${label}: ${checked} examples and stream events match.`);
}
