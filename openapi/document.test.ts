import { describe, expect, it } from 'vitest';
import { loadSpec } from '../src/lib/spec.ts';
import { apiVersions, lookup } from '../src/lib/versions.ts';

type Content = Record<string, unknown>;
type Response = { content?: Content; $ref?: string };
type Operation = {
  operationId: string;
  requestBody?: { content?: Content };
  responses: Record<string, Response>;
};

const spec = loadSpec();
const versions = apiVersions(spec).map((v) => v.version);
const operations = Object.values(
  spec.paths as Record<string, Record<string, Operation | unknown>>,
).flatMap((pathItem) =>
  Object.values(pathItem).filter(
    (o): o is Operation =>
      typeof o === 'object' && o !== null && 'operationId' in o,
  ),
);

const contentOf = (response: Response) =>
  (response.$ref ? (lookup(spec, response.$ref) as Response) : response)
    .content ?? {};

/** The versions a body's media types are given in, such as `2026-12-01`. */
const versionsIn = (content: Content) =>
  Object.keys(content).map((type) => type.match(/; version=(.+)$/)?.[1]);

describe('the OpenAPI document', () => {
  describe.each(operations)('$operationId', (operation) => {
    it('takes a request body in every version', () => {
      const content = operation.requestBody?.content;
      if (content) expect(versionsIn(content).sort()).toEqual(versions);
    });

    it('gives a successful response in every version', () => {
      for (const [status, response] of Object.entries(operation.responses)) {
        const content = contentOf(response);
        if (status.startsWith('2') && Object.keys(content).length > 0) {
          expect(versionsIn(content).sort()).toEqual(versions);
        }
      }
    });

    it('gives every error as plain JSON', () => {
      for (const [status, response] of Object.entries(operation.responses)) {
        if (/^[45]/.test(status)) {
          expect(Object.keys(contentOf(response))).toEqual([
            'application/json',
          ]);
        }
      }
    });
  });
});
