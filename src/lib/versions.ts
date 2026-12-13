// The API versions the OpenAPI document declares, and following its
// references.
//
// One document describes every version. A version is asked for in the
// media type, so where a shape differs between versions an operation has a
// media type for each (see media-types.ts).

export type OpenApiDocument = Record<string, unknown> & {
  info: { version: string; description?: string } & Record<string, unknown>;
  'x-api-versions': ApiVersionInfo[];
};

export type ApiVersionInfo = {
  version: string;
  /** Speculative versions explore what may come next, and may change. */
  status: 'current' | 'speculative' | 'deprecated';
  default: boolean;
  summary: string;
};

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The versions the document declares, oldest first. */
export const apiVersions = (spec: OpenApiDocument) =>
  spec['x-api-versions'].toSorted((a, b) => a.version.localeCompare(b.version));

export const defaultVersion = (spec: OpenApiDocument) => {
  const found = apiVersions(spec).find((v) => v.default);
  if (!found) throw new Error('No default API version declared');
  return found.version;
};

/** Follows a local `$ref` such as `#/components/schemas/UserMessage`. */
export const lookup = (spec: unknown, ref: unknown): unknown => {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) return undefined;
  return ref
    .slice(2)
    .split('/')
    .map((key) => key.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce<unknown>(
      (node, key) => (isNode(node) ? node[key] : undefined),
      spec,
    );
};
