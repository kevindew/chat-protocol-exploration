// The API versions the OpenAPI document declares, and following its
// references.
//
// One document describes every version. A version is asked for in the
// `api-version` header, which OpenAPI can't tie a body to, so where a body
// differs between versions its schema is `anyOf` each version's, marked
// with the versions it's for in `x-versions`.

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

type Versioned = { 'x-versions'?: string[] };

/**
 * The schema of a body in one version: the alternative of its `anyOf` for
 * that version, or the schema itself where every version shares it.
 */
export function schemaForVersion<T extends Versioned & { anyOf?: T[] }>(
  schema: T,
  version: string,
): T {
  const alternatives = schema.anyOf;
  if (!alternatives?.every((a) => a['x-versions'])) return schema;
  const found = alternatives.find((a) => a['x-versions']!.includes(version));
  if (!found) throw new Error(`No schema for version ${version}`);
  return found;
}

/** Whether an example, marked with `x-versions` or not, is for a version. */
export const isForVersion = (example: Versioned, version: string) =>
  example['x-versions']?.includes(version) ?? true;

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
