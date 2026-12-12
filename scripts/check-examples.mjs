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
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';
import { parseEventStream } from '../src/lib/event-stream.mjs';
import { apiVersions, specForVersion } from '../src/lib/versions.mjs';

const specPath = fileURLToPath(new URL('../openapi/chat-api.yaml', import.meta.url));
const fullSpec = parse(readFileSync(specPath, 'utf8'));

const escape = (s) => s.replace(/~/g, '~0').replace(/\//g, '~1');

function checkSpec(spec, label) {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema(spec, 'spec');

  const resolve = (node) => {
    while (node && typeof node === 'object' && typeof node.$ref === 'string') {
      const path = node.$ref.replace(/^#\//, '').split('/').map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
      const target = path.reduce((acc, key) => acc?.[key], spec);
      if (target === undefined) throw new Error(`${label}: unresolvable ${node.$ref}`);
      node = target;
    }
    return node;
  };
  const validatorFor = (schema, pointer) => ajv.getSchema(schema.$ref ? `spec${schema.$ref}` : `spec#${pointer}`);

  const problems = [];
  let checked = 0;
  const report = (where, errors) => {
    problems.push(`[${label}] ${where}\n${errors.map((e) => `  ${e.instancePath || '/'} ${e.message}`).join('\n')}`);
  };

  const checkEventStream = (where, mediaType, text) => {
    const itemSchema = resolve(mediaType.itemSchema);
    const validateItem = validatorFor(mediaType.itemSchema, '');
    const events = parseEventStream(text);
    if (events.length === 0) problems.push(`[${label}] ${where}: no events`);

    events.forEach((event, index) => {
      const at = `${where} event ${index + 1} (${event.event})`;
      checked += 1;
      if (!validateItem(event)) return report(at, validateItem.errors);
      const branchRef = itemSchema.oneOf.find((b) => resolve(b).properties.event.const === event.event).$ref;
      const validateData = ajv.getSchema(`spec${branchRef}/properties/data/contentSchema`);
      if (!validateData(JSON.parse(event.data))) report(at, validateData.errors);
    });

    // The order the API promises.
    const names = events.map((e) => e.event);
    const body = names[0] === 'conversation.created' ? names.slice(1) : names;
    const fail = (message) => problems.push(`[${label}] ${where}: ${message}`);
    if (body.slice(0, 2).join() !== 'user_message.received,assistant_message.started') {
      fail('should start with user_message.received, assistant_message.started');
    }
    if (!['assistant_message.completed', 'error'].includes(names.at(-1))) {
      fail('should end with assistant_message.completed or error');
    }
    const middle = body.slice(2, -1).join(' ');
    if (!/^(assistant_message\.delta ?)*(assistant_message\.component ?)*$/.test(middle)) {
      fail('only deltas, then components, belong between the start and the end');
    }
  };

  const checkMediaType = (where, mediaTypeOrRef, pointer) => {
    const mediaType = resolve(mediaTypeOrRef);
    for (const [name, exampleOrRef] of Object.entries(mediaType.examples ?? {})) {
      const example = resolve(exampleOrRef);
      const at = `${where} example "${name}"`;
      if (mediaType.itemSchema) {
        if (typeof example.serializedValue !== 'string') {
          problems.push(`[${label}] ${at}: a stream example needs a serializedValue`);
          continue;
        }
        checkEventStream(at, mediaType, example.serializedValue);
      } else if (mediaType.schema) {
        checked += 1;
        const validate = validatorFor(mediaType.schema, `${pointer}/schema`);
        if (!validate(example.dataValue)) report(at, validate.errors);
      }
    }
  };

  for (const [path, pathItem] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!operation?.responses) continue;
      const base = `/paths/${escape(path)}/${method}`;
      for (const [type, mt] of Object.entries(operation.requestBody?.content ?? {})) {
        checkMediaType(`${method.toUpperCase()} ${path} request ${type}`, mt, `${base}/requestBody/content/${escape(type)}`);
      }
      for (const [status, responseOrRef] of Object.entries(operation.responses)) {
        const response = resolve(responseOrRef);
        const responseBase = responseOrRef.$ref ? responseOrRef.$ref.slice(1) : `${base}/responses/${status}`;
        for (const [type, mt] of Object.entries(response.content ?? {})) {
          checkMediaType(`${method.toUpperCase()} ${path} ${status} ${type}`, mt, `${responseBase}/content/${escape(type)}`);
        }
      }
    }
  }
  return { problems, checked };
}

const results = [
  { label: 'all versions', ...checkSpec(fullSpec, 'all versions') },
  ...apiVersions(fullSpec).map(({ version }) => ({ label: version, ...checkSpec(specForVersion(fullSpec, version), version) })),
];

const problems = results.flatMap((r) => r.problems);
if (problems.length) {
  console.error(problems.join('\n\n'));
  console.error(`\n${problems.length} problem(s) in the examples.`);
  process.exit(1);
}
for (const { label, checked } of results) {
  console.log(`${label}: all ${checked} examples and stream events match their schemas.`);
}
