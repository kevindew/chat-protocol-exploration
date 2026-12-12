// Loads the OpenAPI document for the site's pages.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse, stringify } from 'yaml';

// Resolved from the project root, as Astro bundles this module elsewhere when it builds.
const specUrl = resolve(process.cwd(), 'openapi/chat-api.yaml');

export const readSpecText = () => readFileSync(specUrl, 'utf8');

export const loadSpec = () => parse(readSpecText());

/**
 * The document as Scalar is given it. Scalar doesn't yet follow `$ref`s to
 * `components.mediaTypes` (new in OpenAPI 3.2), so a referenced stream shows
 * no schema or examples. This inlines those references and leaves the rest
 * of the document as written.
 */
export const specForScalar = () => {
  const spec = loadSpec();
  const mediaTypes = spec.components?.mediaTypes ?? {};
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      const ref = value?.$ref;
      if (typeof ref === 'string' && ref.startsWith('#/components/mediaTypes/')) {
        node[key] = structuredClone(mediaTypes[ref.split('/').pop()]);
      }
      visit(node[key]);
    }
  };
  visit(spec.paths);
  return stringify(spec, { lineWidth: 0 });
};
