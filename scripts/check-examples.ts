// Checks every example in the OpenAPI document against its schema.
//
// Redocly checks JSON examples, but not the Server-Sent Event streams, which
// are given as `serializedValue` text. This parses each stream as the
// `text/event-stream` format, checks every event against the media type's
// `itemSchema`, and checks each event's JSON `data` against its
// `contentSchema`.
//
// Where a body differs between versions, each example is checked against
// the schema of every version it's for: those in its `x-versions`, or all
// of them. So an example that uses something its version doesn't have,
// such as a response in 2026-12-01, fails.
import type { ErrorObject } from 'ajv';
import { parseEventStream } from '../src/lib/event-stream.ts';
import { loadSpec } from '../src/lib/spec.ts';
import {
  createSpecValidator,
  describeErrors,
} from '../src/lib/spec-validator.ts';
import {
  apiVersions,
  isForVersion,
  lookup,
  schemaForVersion,
  type OpenApiDocument,
} from '../src/lib/versions.ts';

type Ref = { $ref: string };
type Schema = Partial<Ref> & { anyOf?: Schema[] };
type Example = {
  dataValue?: unknown;
  serializedValue?: string;
  'x-versions'?: string[];
};
type MediaType = {
  schema?: Schema;
  itemSchema?: Schema;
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

function checkSpec(spec: OpenApiDocument) {
  const { validate, validateStreamEvent } = createSpecValidator(spec);
  const versions = apiVersions(spec).map((v) => v.version);
  const problems: string[] = [];
  let checked = 0;

  const resolve = <T>(node: T | Ref): T => {
    if (!isRef(node)) return node;
    const target = lookup(spec, node.$ref);
    if (target === undefined) throw new Error(`No ${node.$ref}`);
    return resolve(target as T | Ref);
  };
  const fail = (where: string, message: string) =>
    problems.push(`${where}: ${message}`);
  const report = (where: string, errors: ErrorObject[]) => {
    if (errors.length > 0) fail(where, describeErrors(errors));
  };

  const checkEventStream = (
    where: string,
    text: string,
    itemSchema: string,
  ) => {
    const events = parseEventStream(text);
    if (events.length === 0) fail(where, 'no events');
    events.forEach((event, index) => {
      checked += 1;
      report(
        `${where} event ${index + 1} (${event.event})`,
        validateStreamEvent(event, itemSchema),
      );
    });
  };

  /**
   * The pointers of the schemas an example is checked against, one for each
   * version it's for, without repeats where versions share a schema.
   */
  const schemaPointers = (schema: Schema, pointer: string, example: Example) =>
    new Set(
      versions
        .filter((version) => isForVersion(example, version))
        .map((version) => {
          const forVersion = schemaForVersion(schema, version);
          return forVersion === schema && !isRef(schema)
            ? pointer
            : forVersion.$ref!.slice(1);
        }),
    );

  const checkMediaType = (
    where: string,
    mediaTypeOrRef: MediaType | Ref,
    pointer: string,
  ) => {
    const mediaType = resolve(mediaTypeOrRef);
    const at = isRef(mediaTypeOrRef) ? mediaTypeOrRef.$ref.slice(1) : pointer;
    for (const [name, exampleOrRef] of Object.entries(
      mediaType.examples ?? {},
    )) {
      const example = resolve(exampleOrRef);
      const exampleAt = `${where} example "${name}"`;
      if (mediaType.itemSchema) {
        if (typeof example.serializedValue !== 'string') {
          fail(exampleAt, 'a stream example needs a serializedValue');
          continue;
        }
        for (const itemSchema of schemaPointers(
          mediaType.itemSchema,
          `${at}/itemSchema`,
          example,
        )) {
          checkEventStream(exampleAt, example.serializedValue, itemSchema);
        }
      } else if (mediaType.schema) {
        for (const schema of schemaPointers(
          mediaType.schema,
          `${at}/schema`,
          example,
        )) {
          checked += 1;
          report(
            `${exampleAt} against ${schema}`,
            validate(schema, example.dataValue),
          );
        }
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
  return { problems, checked };
}

const { problems, checked } = checkSpec(loadSpec());
if (problems.length > 0) {
  console.error(problems.join('\n\n'));
  console.error(`\n${problems.length} problem(s) in the examples.`);
  process.exit(1);
}
console.log(`${checked} examples and stream events match.`);
