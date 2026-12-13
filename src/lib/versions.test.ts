import { describe, expect, it } from 'vitest';
import {
  apiVersions,
  defaultVersion,
  lookup,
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
