import { describe, expect, it } from 'vitest';
import { loadSpec } from '../lib/spec.ts';
import { apiVersions, type OpenApiDocument } from '../lib/versions.ts';
import {
  referenceFor,
  typeOf,
  type OperationView,
  type Schema,
  type SchemaView,
} from './reference.ts';

const spec = loadSpec();
const versions = apiVersions(spec).map((v) => v.version);
const version = versions[0]!;

const operation = (id: string): OperationView =>
  referenceFor(spec, version)
    .flatMap((tag) => tag.operations)
    .find((op) => op.id === id)!;

const variantsOf = (view: SchemaView | undefined) =>
  view?.kind === 'oneOf' ? view.variants : [];
const fieldsOf = (view: SchemaView | undefined) =>
  view?.kind === 'object' ? view.fields : [];

describe('referenceFor', () => {
  it.each(versions)('lists every request once, in %s', (version) => {
    const paths = spec.paths as Record<string, Record<string, unknown>>;
    const count = Object.values(paths).flatMap((item) =>
      Object.keys(item).filter((key) => key !== 'parameters'),
    ).length;
    const ids = referenceFor(spec, version).flatMap((tag) =>
      tag.operations.map((op) => op.id),
    );

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(count);
  });

  it('lists a request under its most specific tag', () => {
    const tags = referenceFor(spec, version);
    const feedback = tags.find((t) => t.name === 'Feedback')!;

    expect(feedback.operations.map((op) => op.id)).toEqual(['giveFeedback']);
  });

  it("gives the version's media types as headers", () => {
    const headers = operation('addMessage').headers.map((h) => [
      h.name,
      h.type.map((p) => p.text).join(''),
    ]);

    expect(headers).toEqual(
      expect.arrayContaining([
        ['Accept', `text/event-stream; version=${version}`],
        ['Content-Type', `application/vnd.chat+json; version=${version}`],
      ]),
    );
  });

  it('gives path and query parameters, but not headers, as parameters', () => {
    const parameters = operation('listMessages').parameters.map((p) => [
      p.name,
      p.in,
      p.required,
    ]);

    expect(parameters).toEqual([
      ['conversationId', 'path', true],
      ['cursor', 'query', false],
    ]);
  });

  it('calls a versioned schema by its title, without the version', () => {
    const body = operation('listMessages').responses.find(
      (r) => r.status === '200',
    )!.body!;

    expect(body.name).toBe('MessagesPage');
  });

  it('names stream events by the event', () => {
    const body = operation('addMessage').responses.find(
      (r) => r.status === '200',
    )!.body!;

    expect(body.stream).toBe(true);
    expect(variantsOf(body.view).map((v) => v.label)).toContain(
      'invokeStartedEvent',
    );
  });

  it("drills into an event's JSON data down to its block's fields", () => {
    const body = operation('addMessage').responses.find(
      (r) => r.status === '200',
    )!.body!;
    const event = variantsOf(body.view).find(
      (v) => v.label === 'dataBlockEvent',
    )!;
    const data = fieldsOf(event.view).find((f) => f.name === 'data')!;
    const block = fieldsOf(data.nested).find((f) => f.name === 'block')!;
    const sources = variantsOf(block.nested).find(
      (v) => v.label === 'sourcesSummary',
    )!;
    const sourcesData = fieldsOf(sources.view).find((f) => f.name === 'data')!;
    const list = fieldsOf(sourcesData.nested).find(
      (f) => f.name === 'sources',
    )!;

    expect(data.jsonText).toBe(true);
    expect(sources.name).toBe('SourcesSummaryDataBlock');
    expect(fieldsOf(list.nested).map((f) => f.name)).toEqual(['url', 'title']);
  });

  it('has nothing to drill into for an empty object', () => {
    const body = operation('listMessages').responses.find(
      (r) => r.status === '200',
    )!.body!;
    const messages = fieldsOf(body.view).find((f) => f.name === 'messages')!;
    const assistant = variantsOf(messages.nested).find(
      (v) => v.label === 'assistant',
    )!;
    const blocks = fieldsOf(assistant.view).find((f) => f.name === 'blocks')!;
    const data = variantsOf(blocks.nested).find(
      (v) => v.label === 'dataBlock',
    )!;
    const guardrail = variantsOf(data.view).find(
      (v) => v.label === 'guardrailTriggered',
    )!;

    expect(
      fieldsOf(guardrail.view).find((f) => f.name === 'data')!.nested,
    ).toEqual({ kind: 'none' });
  });

  it('makes a curl command from the first example', () => {
    const { curl } = operation('addMessage');

    expect(curl).toContain('curl --request POST "$API_URL/agentic-chat/');
    expect(curl).toContain(`--header "Accept: text/event-stream; version=`);
    expect(curl).toContain('--no-buffer');
    expect(curl).toContain(
      `--data '{"type":"textInput","content":"How do I claim it?"}'`,
    );
  });

  it('leaves out the method and body of a GET', () => {
    const { curl } = operation('listMessages');

    expect(curl).toMatch(/^curl "\$API_URL/);
    expect(curl).not.toContain('--data');
    expect(curl).not.toContain('Content-Type');
  });
});

describe('typeOf', () => {
  const fake = {
    components: {
      schemas: {
        Thing: { type: 'object', properties: {} },
        Id: { type: 'string', format: 'uuid' },
      },
    },
  } as unknown as OpenApiDocument;
  const text = (schema: Schema) =>
    typeOf(fake, schema)
      .map((p) => p.text)
      .join('');

  it.each<[string, Schema, string]>([
    ['names an object', { $ref: '#/components/schemas/Thing' }, 'Thing'],
    [
      'gives what a named value is',
      { $ref: '#/components/schemas/Id' },
      'string (uuid)',
    ],
    ['gives a constant', { const: 'user' }, '"user"'],
    [
      'gives an object that is always empty as its value',
      { type: 'object', properties: {}, additionalProperties: false },
      '{}',
    ],
    ['gives choices', { enum: ['a', 'b'] }, 'one of "a", "b"'],
    [
      'joins alternatives',
      { oneOf: [{ type: 'string' }, { type: 'null' }] },
      'string or null',
    ],
    ['joins types', { type: ['string', 'null'] }, 'string or null'],
    [
      'gives what an array holds',
      { type: 'array', items: { type: 'number' } },
      'array of number',
    ],
    [
      'says JSON is sent as text',
      { contentSchema: { type: 'boolean' } },
      'JSON text: boolean',
    ],
    ['allows anything without a type', {}, 'any'],
  ])('%s', (_, schema, expected) => {
    expect(text(schema)).toBe(expected);
  });
});
