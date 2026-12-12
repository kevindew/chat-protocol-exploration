// Loads the OpenAPI document for the site's pages.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse, stringify } from 'yaml';
import { lookup, specForVersion, type OpenApiDocument } from './versions.ts';

// Resolved from the project root, as Astro bundles this module elsewhere when
// it builds.
const specPath = resolve(process.cwd(), 'openapi/chat-api.yaml');

export const readSpecText = () => readFileSync(specPath, 'utf8');

export const loadSpec = (): OpenApiDocument => parse(readSpecText());

/**
 * A version's document as Scalar is given it. Scalar doesn't yet follow
 * `$ref`s to `components.mediaTypes` (new in OpenAPI 3.2), so a referenced
 * stream shows no schema or examples. This inlines those references and
 * leaves the rest of the document as written.
 */
export function specForScalar(version: string) {
  const spec = specForVersion(loadSpec(), version);
  const inline = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(inline);
    if (typeof node !== 'object' || node === null) return node;
    const ref = (node as { $ref?: unknown }).$ref;
    if (typeof ref === 'string' && ref.startsWith('#/components/mediaTypes/')) {
      return inline(structuredClone(lookup(spec, ref)));
    }
    return Object.fromEntries(
      Object.entries(node).map(([key, value]) => [key, inline(value)]),
    );
  };
  return stringify({ ...spec, paths: inline(spec.paths) }, { lineWidth: 0 });
}
