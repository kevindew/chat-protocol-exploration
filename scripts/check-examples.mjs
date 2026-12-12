// Checks every example in the OpenAPI document against its schema.
//
// Redocly checks JSON examples, but not the Server-Sent Event streams, which
// are given as `serializedValue` text. This parses each stream as the
// `text/event-stream` format, checks every event against the media type's
// `itemSchema`, checks each event's JSON `data` against its `contentSchema`,
// and checks the events come in the order the API promises.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';
import { parseEventStream } from '../src/lib/event-stream.mjs';

const specPath = fileURLToPath(new URL('../openapi/chat-api.yaml', import.meta.url));
const spec = parse(readFileSync(specPath, 'utf8'));

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema(spec, 'spec');

const resolve = (node) => {
  while (node && typeof node === 'object' && typeof node.$ref === 'string') {
    const path = node.$ref.replace(/^#\//, '').split('/').map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
    node = path.reduce((acc, key) => acc?.[key], spec);
    if (node === undefined) throw new Error(`Unresolvable $ref`);
  }
  return node;
};

const validatorFor = (schema, pointer) => {
  if (schema.$ref) return ajv.getSchema(`spec${schema.$ref}`);
  // An inline schema: compile it through the document so its refs resolve.
  return ajv.getSchema(`spec#${pointer}`);
};

const problems = [];
let checked = 0;

const report = (where, errors) => {
  problems.push(`${where}\n${errors.map((e) => `  ${e.instancePath || '/'} ${e.message}`).join('\n')}`);
};

const checkEventStream = (where, mediaType, text) => {
  const itemSchema = resolve(mediaType.itemSchema);
  const validateItem = validatorFor(mediaType.itemSchema, '');
  const branches = itemSchema.oneOf.map(resolve);
  const events = parseEventStream(text);
  if (events.length === 0) problems.push(`${where}: no events`);

  events.forEach((event, index) => {
    const at = `${where} event ${index + 1} (${event.event})`;
    checked += 1;
    if (!validateItem(event)) return report(at, validateItem.errors);
    const branch = branches.find((b) => b.properties.event.const === event.event);
    const validateData = ajv.compile({ $ref: `spec#/components/schemas/${itemSchema.oneOf[branches.indexOf(branch)].$ref.split('/').pop()}/properties/data/contentSchema` });
    if (!validateData(JSON.parse(event.data))) report(at, validateData.errors);
  });

  // The order the API promises.
  const names = events.map((e) => e.event);
  const body = names[0] === 'conversation.created' ? names.slice(1) : names;
  const expectedStart = ['user_message.received', 'assistant_message.started'];
  if (body.slice(0, 2).join() !== expectedStart.join()) {
    problems.push(`${where}: should start with ${expectedStart.join(', ')}`);
  }
  const last = names.at(-1);
  if (!['assistant_message.completed', 'error'].includes(last)) {
    problems.push(`${where}: should end with assistant_message.completed or error`);
  }
  if (body.slice(2, -1).some((n) => n !== 'assistant_message.delta')) {
    problems.push(`${where}: only deltas belong between the start and the end`);
  }
};

const checkMediaType = (where, mediaTypeOrRef, pointer) => {
  const mediaType = resolve(mediaTypeOrRef);
  for (const [name, exampleOrRef] of Object.entries(mediaType.examples ?? {})) {
    const example = resolve(exampleOrRef);
    const at = `${where} example "${name}"`;
    if (mediaType.itemSchema) {
      if (typeof example.serializedValue !== 'string') {
        problems.push(`${at}: a stream example needs a serializedValue`);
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

const escape = (s) => s.replace(/~/g, '~0').replace(/\//g, '~1');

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

if (problems.length) {
  console.error(problems.join('\n\n'));
  console.error(`\n${problems.length} problem(s) in the examples.`);
  process.exit(1);
}
console.log(`All ${checked} examples and stream events match their schemas.`);
