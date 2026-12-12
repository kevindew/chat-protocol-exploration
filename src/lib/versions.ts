// Derives the OpenAPI document for one API version from the full document.
//
// The full document describes every version. Anything a version added is
// marked `x-since-version: "<version>"`: a schema, a property, a branch of a
// oneOf, an example. A version's document is the full document without the
// things marked with a later version, so each version can be shown, checked
// and served on its own.

export type OpenApiDocument = Record<string, unknown> & {
  info: { version: string; description?: string } & Record<string, unknown>;
  'x-api-versions': ApiVersionInfo[];
};

export type ApiVersionInfo = {
  version: string;
  status: 'current' | 'proposed' | 'deprecated';
  default: boolean;
  summary: string;
};

type Node = Record<string, unknown>;

const MARKER = 'x-since-version';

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

/** Follows a local `$ref` such as `#/components/schemas/Message`. */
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

export function specForVersion(
  spec: OpenApiDocument,
  version: string,
): OpenApiDocument {
  const info = apiVersions(spec).find((v) => v.version === version);
  if (!info) throw new Error(`Unknown API version ${version}`);

  // Checked against the full document, so a reference to something that's
  // been left out still counts as pointing at a later version.
  const isLater = (node: unknown): boolean => {
    if (!isNode(node)) return false;
    const since = node[MARKER];
    if (typeof since === 'string' && since > version) return true;
    return typeof node.$ref === 'string' && isLater(lookup(spec, node.$ref));
  };

  // A property that's been left out can't stay required, and a
  // discriminator can't map to a schema that's been left out.
  const withoutDanglingNames = (node: Node): Node => {
    if (isNode(node.properties) && Array.isArray(node.required)) {
      const properties = node.properties;
      node.required = node.required.filter((name) => name in properties);
    }
    if (isNode(node.discriminator) && isNode(node.discriminator.mapping)) {
      node.discriminator.mapping = Object.fromEntries(
        Object.entries(node.discriminator.mapping).filter(
          ([, ref]) => !isLater(lookup(spec, ref)),
        ),
      );
    }
    return node;
  };

  const prune = (node: unknown): unknown => {
    if (Array.isArray(node)) {
      return node.filter((item) => !isLater(item)).map(prune);
    }
    if (!isNode(node)) return node;

    const out: Node = {};
    for (const [key, value] of Object.entries(node)) {
      if (!isLater(value)) out[key] = prune(value);
    }
    return withoutDanglingNames(out);
  };

  const versioned = prune(spec) as OpenApiDocument;
  const status = `${info.status}${info.default ? ', the default' : ''}`;
  versioned.info = {
    ...versioned.info,
    version,
    description: `**This document describes version \`${version}\`** (${status}).\n\n${versioned.info.description ?? ''}`,
  };
  return versioned;
}
