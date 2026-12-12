// Reads what the site's pages show about the API from the OpenAPI document,
// so the pages can't drift from it.
import { marked } from 'marked';
import type { StreamEvent } from '../lib/api-types.ts';
import { parseEventStream } from '../lib/event-stream.ts';
import { loadSpec } from '../lib/spec.ts';
import { apiVersions, defaultVersion, lookup } from '../lib/versions.ts';

type Ref = { $ref: string };
type RawExample = {
  summary?: string;
  description?: string;
  dataValue?: unknown;
  serializedValue?: string;
};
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

const resolve = <T>(node: T | Ref): T =>
  typeof (node as Ref).$ref === 'string'
    ? resolve(lookup(spec, (node as Ref).$ref) as T | Ref)
    : (node as T);

/** The document's name in the reference, which Scalar makes its anchors from. */
export const REFERENCE_TITLE = 'Chat API';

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

const namedExample = (name: string) =>
  resolve(
    (spec.components as { examples: Record<string, RawExample> }).examples[
      name
    ] as RawExample,
  );

/** A named example from `components.examples`. */
export const exampleValue = (name: string) => namedExample(name).dataValue;

export const exampleText = (name: string) =>
  namedExample(name).serializedValue ?? '';

export const exampleSummary = (name: string) => namedExample(name).summary;

/** A named stream example as events, with their `data` parsed. */
export const streamExample = (name: string): StreamEvent[] =>
  parseEventStream(exampleText(name)).map(
    (e) => ({ event: e.event, data: JSON.parse(e.data) }) as StreamEvent,
  );

/** A schema from the document, such as `TextMessageInput`. */
export const schema = (name: string) =>
  (spec.components as { schemas: Record<string, unknown> }).schemas[name];

export const json = (value: unknown) => JSON.stringify(value, null, 2);

type ListedMessage = { id: string; messageType: string };

/**
 * The user message a stream example answers. The stream doesn't carry it,
 * so it's found in the document's examples of listed messages, just before
 * the assistant message the stream builds.
 */
export function userMessageFor(streamName: string): unknown {
  const started = streamExample(streamName).find(
    (e) => e.event === 'invokeStarted',
  );
  const id = started?.event === 'invokeStarted' ? started.data.messageId : '';
  const examples = (spec.components as { examples: Record<string, RawExample> })
    .examples;
  for (const example of Object.values(examples)) {
    const messages = (example.dataValue as { messages?: ListedMessage[] })
      ?.messages;
    const index = messages?.findIndex((m) => m.id === id) ?? -1;
    if (messages && index > 0) return messages[index - 1];
  }
  throw new Error(`No listed messages answered by ${streamName}`);
}
