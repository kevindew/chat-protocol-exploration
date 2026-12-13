// Reads what the site's pages show about the API from the OpenAPI document,
// so the pages can't drift from it.
import { marked } from 'marked';
import { loadSpec } from '../lib/spec.ts';
import { apiVersions, defaultVersion } from '../lib/versions.ts';

type RawOperation = {
  summary: string;
  tags?: string[];
};

export type Operation = {
  method: string;
  path: string;
  summary: string;
  tags: string[];
  /** Where the reference describes the operation. */
  referenceHref: string;
};

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'query'];

export const spec = loadSpec();
export const versions = apiVersions(spec);
export const theDefaultVersion = defaultVersion(spec);

/** The document's name in the reference, which Scalar makes its anchors from. */
export const REFERENCE_TITLE = 'Agentic Chat API';

// As Scalar makes them: lower case, with hyphens for spaces.
const slug = (name: string) => name.trim().toLowerCase().replace(/\s+/g, '-');

const referenceHref = (method: string, path: string, tag?: string) =>
  `/reference/#${slug(REFERENCE_TITLE)}/${tag ? `tag/${slug(tag)}/` : ''}${method}${path}`;

export const markdown = (text = '') => marked.parse(text, { async: false });

export const markdownInline = (text = '') =>
  marked.parseInline(text, { async: false });

export function operations(): Operation[] {
  const paths = spec.paths as Record<string, Record<string, RawOperation>>;
  return Object.entries(paths).flatMap(([path, pathItem]) =>
    METHODS.filter((method) => pathItem[method]).map((method) => {
      const operation = pathItem[method]!;
      const tags = operation.tags ?? [];
      return {
        method: method.toUpperCase(),
        path,
        summary: operation.summary,
        tags,
        referenceHref: referenceHref(method.toUpperCase(), path, tags[0]),
      };
    }),
  );
}
