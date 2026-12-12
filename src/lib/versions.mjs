// Derives the OpenAPI document for one API version from the full document.
//
// The full document describes every version. Anything a version added is
// marked `x-since-version: "<version>"`: a schema, a property, a branch of a
// oneOf, an example. A version's document is the full document without the
// things marked with a later version, so each version can be shown, checked
// and served on its own.

const MARKER = 'x-since-version';

/** The versions the document declares, oldest first. */
export const apiVersions = (spec) =>
  [...spec['x-api-versions']].sort((a, b) => a.version.localeCompare(b.version));

export const defaultVersion = (spec) => apiVersions(spec).find((v) => v.default).version;

const lookup = (spec, ref) => {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) return undefined;
  return ref
    .slice(2)
    .split('/')
    .map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((node, key) => node?.[key], spec);
};

/**
 * @param {object} spec The full document.
 * @param {string} version An API version, such as "2026-12-12".
 */
export function specForVersion(spec, version) {
  // Compare against the full document, so a reference to something that's
  // been removed is still recognised as pointing at a later version.
  const isLater = (node) => {
    if (!node || typeof node !== 'object') return false;
    if (typeof node[MARKER] === 'string' && node[MARKER] > version) return true;
    return typeof node.$ref === 'string' && isLater(lookup(spec, node.$ref));
  };

  const prune = (node) => {
    if (Array.isArray(node)) {
      return node.filter((item) => !isLater(item)).map(prune);
    }
    if (!node || typeof node !== 'object') return node;

    const out = {};
    for (const [key, value] of Object.entries(node)) {
      if (isLater(value)) continue;
      out[key] = prune(value);
    }

    // A removed property can't stay required.
    if (out.properties && Array.isArray(out.required)) {
      out.required = out.required.filter((name) => name in out.properties);
    }
    // Nor can a discriminator map to a removed schema.
    if (out.discriminator?.mapping) {
      out.discriminator.mapping = Object.fromEntries(
        Object.entries(out.discriminator.mapping).filter(([, ref]) => !isLater(lookup(spec, ref))),
      );
    }
    return out;
  };

  const versioned = prune(spec);
  const meta = apiVersions(spec).find((v) => v.version === version);
  if (!meta) throw new Error(`Unknown API version ${version}`);
  versioned.info = {
    ...versioned.info,
    version,
    description: `**This document describes version \`${version}\`** (${meta.status}${meta.default ? ', the default' : ''}).\n\n${versioned.info.description}`,
  };
  return versioned;
}
