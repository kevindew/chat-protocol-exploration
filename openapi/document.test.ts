import { describe, expect, it } from 'vitest';
import { API_VERSION_HEADER } from '../src/lib/api-version.ts';
import { loadSpec } from '../src/lib/spec.ts';
import { apiVersions, defaultVersion, lookup } from '../src/lib/versions.ts';

type Ref = { $ref?: string };
type Schema = { anyOf?: (Schema & { 'x-versions'?: string[] })[] };
type MediaType = Ref & { schema?: Schema; itemSchema?: Schema };
type Content = Record<string, MediaType>;
type Response = Ref & { content?: Content };
type Parameter = Ref & {
  in: string;
  name: string;
  schema: { enum: string[]; default: string };
};
type Operation = {
  operationId: string;
  parameters?: Parameter[];
  requestBody?: { content?: Content };
  responses: Record<string, Response>;
};
type PathItem = Record<string, unknown> & { parameters?: Parameter[] };

const spec = loadSpec();
const versions = apiVersions(spec).map((v) => v.version);

const resolve = <T extends Ref>(node: T): T =>
  node.$ref ? resolve(lookup(spec, node.$ref) as T) : node;

const operations = Object.values(
  spec.paths as Record<string, PathItem>,
).flatMap((pathItem) =>
  Object.values(pathItem)
    .filter(
      (o): o is Operation =>
        typeof o === 'object' && o !== null && 'operationId' in o,
    )
    .map((operation) => ({
      ...operation,
      parameters: [
        ...(pathItem.parameters ?? []),
        ...(operation.parameters ?? []),
      ].map(resolve),
    })),
);

const contentOf = (response: Response) => resolve(response).content ?? {};

/** The bodies an operation takes and gives when it succeeds. */
const bodiesOf = (operation: Operation) => [
  ...Object.values(operation.requestBody?.content ?? {}),
  ...Object.entries(operation.responses)
    .filter(([status]) => status.startsWith('2'))
    .flatMap(([, response]) => Object.values(contentOf(response))),
];

describe('the OpenAPI document', () => {
  describe.each(operations)('$operationId', (operation) => {
    const versionHeader = operation.parameters.find(
      (p) => p.in === 'header' && p.name === API_VERSION_HEADER,
    );

    it('takes the version header, with every version', () => {
      expect(versionHeader?.schema.enum).toEqual(versions);
      expect(versionHeader?.schema.default).toBe(defaultVersion(spec));
    });

    it('gives a body that differs by version once for each version', () => {
      for (const mediaType of bodiesOf(operation).map(resolve)) {
        const alternatives = (mediaType.schema ?? mediaType.itemSchema)?.anyOf;
        if (!alternatives?.some((a) => a['x-versions'])) continue;
        expect(alternatives.flatMap((a) => a['x-versions']).sort()).toEqual(
          versions,
        );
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
