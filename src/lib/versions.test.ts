import { describe, expect, it } from 'vitest';
import {
  apiVersions,
  defaultVersion,
  isForVersion,
  lookup,
  schemaForVersion,
  type OpenApiDocument,
} from './versions.ts';

const spec = {
  openapi: '3.2.0',
  info: { title: 'Test', version: 'all' },
  'x-api-versions': [
    {
      version: '2027-01-01',
      status: 'speculative',
      default: false,
      summary: '',
    },
    { version: '2026-01-01', status: 'current', default: true, summary: '' },
  ],
  components: { schemas: { 'a/b': { type: 'string' } } },
} as unknown as OpenApiDocument;

describe('apiVersions', () => {
  it('lists the versions oldest first', () => {
    expect(apiVersions(spec).map((v) => v.version)).toEqual([
      '2026-01-01',
      '2027-01-01',
    ]);
  });
});

describe('defaultVersion', () => {
  it('is the version marked as the default', () => {
    expect(defaultVersion(spec)).toBe('2026-01-01');
  });
});

describe('lookup', () => {
  it('follows a reference, unescaping its keys', () => {
    expect(lookup(spec, '#/components/schemas/a~1b')).toEqual({
      type: 'string',
    });
  });
});

describe('schemaForVersion', () => {
  type Schema = { $ref?: string; anyOf?: Schema[]; 'x-versions'?: string[] };
  const a: Schema = { $ref: '#/a', 'x-versions': ['2026-01-01'] };
  const b: Schema = { $ref: '#/b', 'x-versions': ['2027-01-01'] };

  it("picks the version's alternative", () => {
    expect(schemaForVersion<Schema>({ anyOf: [a, b] }, '2027-01-01')).toBe(b);
  });

  it('gives a schema without versioned alternatives as it is', () => {
    const schema: Schema = { anyOf: [{ $ref: '#/a' }, { $ref: '#/b' }] };

    expect(schemaForVersion(schema, '2027-01-01')).toBe(schema);
  });

  it('fails for a version with no alternative', () => {
    expect(() =>
      schemaForVersion<Schema>({ anyOf: [a] }, '2027-01-01'),
    ).toThrow();
  });
});

describe('isForVersion', () => {
  it('is true for an example marked with the version', () => {
    expect(isForVersion({ 'x-versions': ['2027-01-01'] }, '2027-01-01')).toBe(
      true,
    );
  });

  it('is false for an example marked with other versions', () => {
    expect(isForVersion({ 'x-versions': ['2027-01-01'] }, '2026-01-01')).toBe(
      false,
    );
  });

  it('is true for an unmarked example', () => {
    expect(isForVersion({}, '2026-01-01')).toBe(true);
  });
});
