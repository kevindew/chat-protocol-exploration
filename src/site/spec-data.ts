// Reads what the site's pages show about the API from the OpenAPI document,
// so the pages can't drift from it.
import { marked } from 'marked';
import { loadSpec } from '../lib/spec.ts';
import { apiVersions, defaultVersion } from '../lib/versions.ts';
import { sitePath } from './paths.ts';

type RawOperation = {
  operationId: string;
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

/** The document's name in Scalar's reference. */
export const REFERENCE_TITLE = 'Agentic Chat API';

type Server = { url: string; variables?: Record<string, { default: string }> };

/** The first server's address, with its variables' defaults. */
export const serverUrl = (() => {
  const server = (spec.servers as Server[])[0]!;
  return server.url.replace(
    /\{(\w+)\}/g,
    (_, name: string) => server.variables?.[name]?.default ?? name,
  );
})();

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
        referenceHref: sitePath(`/reference/#${operation.operationId}`),
      };
    }),
  );
}
