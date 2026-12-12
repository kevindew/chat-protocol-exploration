// Reads what the site's pages show about the API from the OpenAPI document,
// so the pages can't drift from it.
import { marked } from 'marked';
import type { StreamEvent } from '../lib/api-types.ts';
import { parseEventStream } from '../lib/event-stream.ts';
import { parseMediaType } from '../lib/media-types.ts';
import { loadSpec } from '../lib/spec.ts';
import { apiVersions, defaultVersion, lookup } from '../lib/versions.ts';

type Ref = { $ref: string };
type RawExample = {
  summary?: string;
  description?: string;
  dataValue?: unknown;
  serializedValue?: string;
};
type RawMediaType = { examples?: Record<string, RawExample | Ref> };
type RawResponse = {
  summary?: string;
  description?: string;
  headers?: Record<string, unknown>;
  content?: Record<string, RawMediaType | Ref>;
};
type RawOperation = {
  operationId: string;
  summary: string;
  description?: string;
  tags?: string[];
  requestBody?: { content?: Record<string, RawMediaType | Ref> };
  responses: Record<string, RawResponse | Ref>;
};

export type Example = {
  name: string;
  summary: string;
  description?: string;
  /** The version the example's media type is for, if it's for one. */
  version?: string;
  contentType: string;
  dataValue?: unknown;
  serializedValue?: string;
};

export type Operation = {
  id: string;
  method: string;
  path: string;
  summary: string;
  description?: string;
  tags: string[];
  requestExamples: Example[];
  responses: {
    status: string;
    summary?: string;
    description?: string;
    headers: string[];
    examples: Example[];
  }[];
};

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'query'];

export const spec = loadSpec();
export const versions = apiVersions(spec);
export const theDefaultVersion = defaultVersion(spec);

const resolve = <T>(node: T | Ref): T =>
  typeof (node as Ref).$ref === 'string'
    ? resolve(lookup(spec, (node as Ref).$ref) as T | Ref)
    : (node as T);

export const markdown = (text = '') => marked.parse(text, { async: false });

const examplesOf = (content: Record<string, RawMediaType | Ref> = {}) =>
  Object.entries(content).flatMap(([contentType, mediaType]) =>
    Object.entries(resolve(mediaType).examples ?? {}).map(
      ([name, exampleOrRef]): Example => {
        const example = resolve(exampleOrRef);
        return {
          name,
          summary: example.summary ?? name,
          description: example.description,
          version: parseMediaType(contentType).params.version,
          contentType,
          dataValue: example.dataValue,
          serializedValue: example.serializedValue,
        };
      },
    ),
  );

export function operations(): Operation[] {
  const paths = spec.paths as Record<string, Record<string, RawOperation>>;
  return Object.entries(paths).flatMap(([path, pathItem]) =>
    METHODS.filter((method) => pathItem[method]).map((method) => {
      const operation = pathItem[method]!;
      return {
        id: operation.operationId,
        method: method.toUpperCase(),
        path,
        summary: operation.summary,
        description: operation.description,
        tags: operation.tags ?? [],
        requestExamples: examplesOf(operation.requestBody?.content),
        responses: Object.entries(operation.responses).map(
          ([status, responseOrRef]) => {
            const response = resolve(responseOrRef);
            return {
              status,
              summary: response.summary,
              description: response.description,
              headers: Object.keys(response.headers ?? {}),
              examples: examplesOf(response.content),
            };
          },
        ),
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

type ListedMessage = { id: string; role: string };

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
