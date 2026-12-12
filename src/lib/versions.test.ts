import { describe, expect, it } from 'vitest';
import {
  defaultVersion,
  specForVersion,
  type OpenApiDocument,
} from './versions.ts';

const later = { 'x-since-version': '2027-01-01' };

const spec = {
  openapi: '3.2.0',
  info: { title: 'Test', version: 'all' },
  'x-api-versions': [
    { version: '2027-01-01', status: 'proposed', default: false, summary: '' },
    { version: '2026-01-01', status: 'current', default: true, summary: '' },
  ],
  components: {
    schemas: {
      Input: {
        oneOf: [
          { $ref: '#/components/schemas/Text' },
          { $ref: '#/components/schemas/Answer' },
        ],
        discriminator: {
          propertyName: 'type',
          mapping: {
            text: '#/components/schemas/Text',
            answer: '#/components/schemas/Answer',
          },
        },
      },
      Text: {
        type: 'object',
        properties: {
          content: { type: 'string' },
          extra: { type: 'string', ...later },
        },
        required: ['content', 'extra'],
      },
      Answer: { type: 'object', ...later },
    },
  },
} as unknown as OpenApiDocument;

describe('specForVersion', () => {
  it('leaves out what a later version added, and references to it', () => {
    const versioned = specForVersion(spec, '2026-01-01') as typeof spec & {
      components: { schemas: Record<string, Record<string, unknown>> };
    };
    const { Input, Text, Answer } = versioned.components.schemas;

    expect(Answer).toBeUndefined();
    expect(Input.oneOf).toEqual([{ $ref: '#/components/schemas/Text' }]);
    expect(Input.discriminator).toMatchObject({
      mapping: { text: '#/components/schemas/Text' },
    });
    expect(Text.properties).not.toHaveProperty('extra');
    expect(Text.required).toEqual(['content']);
    expect(versioned.info.version).toBe('2026-01-01');
  });

  it('keeps everything up to and including the version', () => {
    const versioned = specForVersion(spec, '2027-01-01');

    expect(versioned.components).toEqual(spec.components);
  });

  it('rejects a version the document does not declare', () => {
    expect(() => specForVersion(spec, '2025-01-01')).toThrow();
  });
});

describe('defaultVersion', () => {
  it('is the version marked as the default', () => {
    expect(defaultVersion(spec)).toBe('2026-01-01');
  });
});
