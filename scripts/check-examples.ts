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
// 2026-12-12 client would be sent.
import { Ajv2020, type ErrorObject } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import { parseEventStream } from '../src/lib/event-stream.ts';
import { loadSpec } from '../src/lib/spec.ts';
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
type EventSchema = { properties: { event: { const: string } } };

// ajv-formats is CommonJS, so its default export arrives wrapped.
const addFormats =
  addFormatsModule as unknown as typeof addFormatsModule.default;

const escape = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');
const isRef = (node: unknown): node is Ref =>
  typeof (node as Ref | undefined)?.$ref === 'string';

const STREAM_START = 'user_message.received,assistant_message.started';
const STREAM_MIDDLE =
  /^(assistant_message\.delta ?)*(assistant_message\.component ?)*$/;
const STREAM_ENDS = ['assistant_message.completed', 'error'];

function checkSpec(spec: OpenApiDocument, label: string) {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema(spec, 'spec');

  const problems: string[] = [];
  let checked = 0;

  const resolve = <T>(node: T | Ref): T => {
    if (!isRef(node)) return node;
    const target = lookup(spec, node.$ref);
    if (target === undefined) throw new Error(`${label}: no ${node.$ref}`);
    return resolve(target as T | Ref);
  };
  const validator = (pointer: string) => {
    const validate = ajv.getSchema(`spec#${pointer}`);
    if (!validate) throw new Error(`${label}: no schema at ${pointer}`);
    return validate;
  };
  const fail = (where: string, message: string) =>
    problems.push(`[${label}] ${where}: ${message}`);
  const report = (where: string, errors: ErrorObject[] | null | undefined) =>
    fail(
      where,
      (errors ?? [])
        .map((e) => `\n  ${e.instancePath || '/'} ${e.message}`)
        .join(''),
    );

  const checkStreamOrder = (where: string, names: string[]) => {
    const body = names[0] === 'conversation.created' ? names.slice(1) : names;
    if (body.slice(0, 2).join() !== STREAM_START) {
      fail(where, `should start with ${STREAM_START}`);
    }
    if (!STREAM_ENDS.includes(names.at(-1) ?? '')) {
      fail(where, `should end with one of ${STREAM_ENDS.join(', ')}`);
    }
    if (!STREAM_MIDDLE.test(body.slice(2, -1).join(' '))) {
      fail(where, 'only deltas, then components, belong in the middle');
    }
  };

  const checkEventStream = (where: string, itemSchema: Ref, text: string) => {
    const branches = resolve<{ oneOf: Ref[] }>(itemSchema).oneOf;
    const validateItem = validator(itemSchema.$ref.slice(1));
    const events = parseEventStream(text);
    if (events.length === 0) fail(where, 'no events');

    events.forEach((event, index) => {
      const at = `${where} event ${index + 1} (${event.event})`;
      checked += 1;
      if (!validateItem(event)) return report(at, validateItem.errors);
      const branch = branches.find(
        (b) => resolve<EventSchema>(b).properties.event.const === event.event,
      );
      const validateData = validator(
        `${branch?.$ref.slice(1)}/properties/data/contentSchema`,
      );
      if (!validateData(JSON.parse(event.data))) {
        report(at, validateData.errors);
      }
    });
    checkStreamOrder(
      where,
      events.map((e) => e.event ?? ''),
    );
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
          checkEventStream(at, mediaType.itemSchema, example.serializedValue);
        }
      } else if (mediaType.schema) {
        checked += 1;
        const schemaPointer = isRef(mediaType.schema)
          ? mediaType.schema.$ref.slice(1)
          : `${pointer}/schema`;
        const validate = validator(schemaPointer);
        if (!validate(example.dataValue)) report(at, validate.errors);
      }
    }
  };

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
