import { describe, expect, it } from 'vitest';
import { loadSpec } from '../lib/spec.ts';
import { apiVersions, lookup, type OpenApiDocument } from '../lib/versions.ts';
import { objectSections, typeOf, type Schema } from './objects.ts';

const spec = loadSpec();
const versions = apiVersions(spec).map((v) => v.version);
const version = versions[0]!;

describe('objectSections', () => {
  it.each(versions)(
    'documents each object once and links only to them, in %s',
    (version) => {
      const entries = objectSections(spec, version).flatMap((s) => s.entries);
      const ids = entries.map((e) => e.id);
      const hrefs = entries.flatMap((e) => [
        ...e.variants,
        ...e.fields.flatMap((f) => f.type),
      ]);

      expect(new Set(ids).size).toBe(ids.length);
      for (const part of hrefs.filter((p) => p.href)) {
        expect(ids).toContain(part.href!.slice(1));
      }
    },
  );

  it('lists every structured component', () => {
    const components = objectSections(spec, version)
      .find((s) => s.key === 'components')!
      .entries.map((e) => e.title);
    const { mapping } = (
      lookup(spec, '#/components/schemas/StructuredComponent') as {
        discriminator: { mapping: Record<string, string> };
      }
    ).discriminator;

    expect(components).toEqual(expect.arrayContaining(Object.keys(mapping)));
  });

  it('names events by the event', () => {
    const events = objectSections(spec, version).find(
      (s) => s.key === 'events',
    )!;

    expect(events.entries.map((e) => e.title)).toContain('invokeStarted');
  });

  it('says which fields an object has exactly one of', () => {
    // No object has such a rule now, so give one to a copy of the spec.
    const withRule = structuredClone(spec);
    Object.assign(
      lookup(withRule, '#/components/schemas/UserMessage') as object,
      { oneOf: [{ required: ['blocks'] }, { required: ['createdAt'] }] },
    );
    const user = objectSections(withRule, version)
      .find((s) => s.key === 'messages')!
      .entries.find((e) => e.id === 'UserMessage')!;

    expect(user.exactlyOneOf).toEqual(['blocks', 'createdAt']);
    expect(user.fields.map((f) => f.name)).toContain('blocks');
  });

  it('lists the fields of inline objects and arrays after their own', () => {
    const weather = objectSections(spec, version)
      .find((s) => s.key === 'components')!
      .entries.find((e) => e.title === 'weather')!;
    const fields = weather.fields.map((f) => f.name);

    expect(fields).toEqual(
      expect.arrayContaining(['data', 'data.forecast', 'data.forecast[].date']),
    );
    expect(fields.indexOf('data.forecast[].date')).toBeGreaterThan(
      fields.indexOf('data.forecast'),
    );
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
  const links = {
    documented: new Set(['Thing']),
    components: new Map([['sources', 'SourcesComponent']]),
  };
  const text = (schema: Schema, field?: string) =>
    typeOf(fake, schema, links, field)
      .map((p) => (p.href ? `[${p.text}](${p.href})` : p.text))
      .join('');

  it.each<[string, Schema, string]>([
    [
      'links a documented object',
      { $ref: '#/components/schemas/Thing' },
      '[Thing](#Thing)',
    ],
    [
      'inlines an undocumented one',
      { $ref: '#/components/schemas/Id' },
      'string (uuid)',
    ],
    ['gives a constant', { const: 'user' }, '"user"'],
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
      'follows a content schema',
      { contentSchema: { type: 'boolean' } },
      'boolean',
    ],
    ['allows anything without a type', {}, 'any'],
  ])('%s', (_, schema, expected) => {
    expect(text(schema)).toBe(expected);
  });

  it('links the kinds of component it has, in a component field', () => {
    const schema = { enum: ['sources', 'callout'] };

    expect(text(schema, 'component')).toBe(
      'one of ["sources"](#SourcesComponent), "callout"',
    );
    expect(text(schema, 'other')).toBe('one of "sources", "callout"');
  });
});
