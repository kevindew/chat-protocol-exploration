import { describe, expect, it } from 'vitest';
import { loadSpec } from '../src/lib/spec.ts';
import { apiVersions, defaultVersion, lookup } from '../src/lib/versions.ts';

type Content = Record<string, unknown>;
type Response = { content?: Content; $ref?: string };
type Operation = {
  operationId: string;
  requestBody?: { content?: Content };
  responses: Record<string, Response>;
};

const spec = loadSpec();
const versions = apiVersions(spec).map((v) => v.version);
const theDefault = defaultVersion(spec);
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
  Object.keys(content).flatMap((type) => {
    const version = type.match(/; version=(.+)$/)?.[1];
    return version ? [version] : [];
  });

const streams = (operation: Operation) =>
  Object.values(operation.responses).some((response) =>
    Object.keys(contentOf(response)).some((type) =>
      type.startsWith('text/event-stream'),
    ),
  );

/** The bodies an operation takes and gives when it succeeds. */
const bodiesOf = (operation: Operation) => [
  ...(operation.requestBody?.content ? [operation.requestBody.content] : []),
  ...Object.entries(operation.responses)
    .filter(([status]) => status.startsWith('2'))
    .map(([, response]) => contentOf(response))
    .filter((content) => Object.keys(content).length > 0),
];

describe('the OpenAPI document', () => {
  describe.each(operations)('$operationId', (operation) => {
    it('takes and gives bodies in every version', () => {
      for (const content of bodiesOf(operation)) {
        expect(versionsIn(content).sort()).toEqual(versions);
      }
    });

    it.skipIf(streams(operation))(
      'takes and gives plain JSON in the default version',
      () => {
        for (const content of bodiesOf(operation)) {
          expect(content['application/json']).toEqual(
            content[`application/vnd.agentic-chat+json; version=${theDefault}`],
          );
        }
      },
    );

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
