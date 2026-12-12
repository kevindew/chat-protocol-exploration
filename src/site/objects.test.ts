import { describe, expect, it } from 'vitest';
import type { ApiVersion } from '../lib/api-types.ts';
import { loadSpec } from '../lib/spec.ts';
import { supportsComponent, COMPONENT_SINCE } from '../lib/versioned.ts';
import { apiVersions, type OpenApiDocument } from '../lib/versions.ts';
import { objectSections, typeOf, type Schema } from './objects.ts';

const spec = loadSpec();
const versions = apiVersions(spec).map((v) => v.version as ApiVersion);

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

  it.each(versions)('lists the structured components of %s', (version) => {
    const components = objectSections(spec, version)
      .find((s) => s.key === 'components')!
      .entries.map((e) => e.title);
    const expected = Object.keys(COMPONENT_SINCE).filter((name) =>
      supportsComponent(name, version),
    );

    for (const name of Object.keys(COMPONENT_SINCE)) {
      expect(components.includes(name)).toBe(expected.includes(name));
    }
  });

  it('names events by the event', () => {
    const events = objectSections(spec, versions[0]!).find(
      (s) => s.key === 'events',
    )!;

    expect(events.entries.map((e) => e.title)).toContain('invokeStarted');
  });

  it('says which fields an object has exactly one of', () => {
    const user = objectSections(spec, '2027-03-01')
      .find((s) => s.key === 'messages')!
      .entries.find((e) => e.id === 'InteractiveUserMessage')!;

    expect(user.exactlyOneOf).toEqual(['components', 'response']);
    expect(user.fields.map((f) => f.name)).toContain('response');
  });

  it('lists the fields of inline objects and arrays after their own', () => {
    const weather = objectSections(spec, '2027-06-01')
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
