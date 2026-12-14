// Lays out the API reference for a version from the OpenAPI document: each
// request, grouped by tag, with its headers, its request body and its
// responses in that version. Bodies are given as views a page can
// drill into, field by field, so the reference covers every object a
// request uses without listing them separately.
import { API_VERSION_HEADER } from '../lib/api-version.ts';
import {
  isForVersion,
  lookup,
  schemaForVersion,
  type OpenApiDocument,
} from '../lib/versions.ts';

export type Schema = {
  $ref?: string;
  title?: string;
  type?: string | string[];
  const?: unknown;
  enum?: unknown[];
  format?: string;
  description?: string;
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  oneOf?: Schema[];
  anyOf?: Schema[];
  'x-versions'?: string[];
  contentSchema?: Schema;
  discriminator?: { mapping?: Record<string, string> };
  additionalProperties?: unknown;
  default?: unknown;
};

/** A piece of a type, in code if it's a value. */
export type TypePart = { text: string; code?: boolean };

/** What a value is made of, for a reader to drill into. */
export type SchemaView =
  | { kind: 'object'; fields: Field[] }
  | { kind: 'oneOf'; variants: Variant[] }
  | { kind: 'none' };

export type Field = {
  name: string;
  required: boolean;
  type: TypePart[];
  description?: string;
  /** What the field holds, where it has fields or variants of its own. */
  nested: SchemaView;
  /** JSON sent as text, such as an event's `data`: shown open. */
  jsonText: boolean;
};

export type Variant = {
  /** What tells it apart, such as its `type` or event name. */
  label: string;
  /** What the schema's called, where it differs from the label. */
  name?: string;
  description?: string;
  view: SchemaView;
};

export type Header = {
  name: string;
  /** Where a parameter goes, such as `path` or `query`. */
  in?: string;
  required: boolean;
  type: TypePart[];
  description?: string;
};

export type Body = {
  mediaType: string;
  stream: boolean;
  /** What the schema's called, such as `CreateMessage`. */
  name?: string;
  description?: string;
  view: SchemaView;
  /** The versions where the body has a different schema. */
  otherVersions: string[];
};

export type ResponseView = {
  status: string;
  summary?: string;
  description?: string;
  headers: Header[];
  body?: Body;
};

export type OperationView = {
  id: string;
  method: string;
  path: string;
  summary: string;
  description?: string;
  streams: boolean;
  /** The path and query parameters. */
  parameters: Header[];
  headers: Header[];
  requestBody?: Body;
  responses: ResponseView[];
  curl: string;
};

export type TagView = {
  name: string;
  description?: string;
  operations: OperationView[];
};

export type Authentication = {
  description?: string;
  tokenUrl?: string;
  scopes: { name: string; description: string }[];
};

type Parameter = {
  in: string;
  name: string;
  required?: boolean;
  description?: string;
  schema?: Schema;
  example?: unknown;
};
type MediaTypeObject = {
  schema?: Schema;
  itemSchema?: Schema;
  examples?: Record<
    string,
    { dataValue?: unknown; $ref?: string; 'x-versions'?: string[] }
  >;
};
type Response = {
  summary?: string;
  description?: string;
  headers?: Record<string, Header & { schema?: Schema; $ref?: string }>;
  content?: Record<string, MediaTypeObject & { $ref?: string }>;
  $ref?: string;
};
type Operation = {
  operationId: string;
  summary: string;
  description?: string;
  tags?: string[];
  parameters?: (Parameter & { $ref?: string })[];
  requestBody?: {
    content: Record<string, MediaTypeObject & { $ref?: string }>;
  };
  responses: Record<string, Response>;
};
type PathItem = Record<string, unknown> & {
  parameters?: (Parameter & { $ref?: string })[];
};
type Tag = { name: string; description?: string; kind?: string };

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'query'];

// Nothing in the document nests this deep; it stops a loop if something
// ever refers back to itself.
const MAX_DEPTH = 15;

const schemaName = (ref: string) => ref.split('/').at(-1)!;

/**
 * What to call a named schema: its title, which leaves out a version
 * suffix, or else its name.
 */
const displayName = (spec: OpenApiDocument, ref: string) =>
  (lookup(spec, ref) as Schema | undefined)?.title ?? schemaName(ref);

const resolver =
  (spec: OpenApiDocument) =>
  <T extends object>(node: T & { $ref?: string }): T =>
    node.$ref ? resolver(spec)(lookup(spec, node.$ref) as T) : node;

const code = (value: unknown): TypePart => ({
  text: JSON.stringify(value),
  code: true,
});

const joined = (parts: TypePart[][], separator: string) =>
  parts.flatMap((part, i) => (i === 0 ? part : [{ text: separator }, ...part]));

/** A type in words, such as `array of TextBlock` or `string (uuid)`. */
export function typeOf(spec: OpenApiDocument, schema: Schema): TypePart[] {
  if (schema.$ref) {
    const target = lookup(spec, schema.$ref) as Schema;
    // A named object or union is given by its name; anything else, such as
    // a UUID, by what it is.
    if (target.properties || target.oneOf) {
      return [{ text: displayName(spec, schema.$ref) }];
    }
    return typeOf(spec, target);
  }
  if (schema.contentSchema) {
    return [{ text: 'JSON text: ' }, ...typeOf(spec, schema.contentSchema)];
  }
  if (schema.const !== undefined) return [code(schema.const)];
  // An object that can't have any properties has only one value.
  if (
    schema.properties &&
    Object.keys(schema.properties).length === 0 &&
    schema.additionalProperties === false
  ) {
    return [code({})];
  }
  if (schema.enum) {
    return [
      { text: 'one of ' },
      ...joined(
        schema.enum.map((v) => [code(v)]),
        ', ',
      ),
    ];
  }
  if (schema.oneOf) {
    return joined(
      schema.oneOf.map((s) => typeOf(spec, s)),
      ' or ',
    );
  }
  if (Array.isArray(schema.type)) {
    return joined(
      schema.type.map((type) => typeOf(spec, { ...schema, type })),
      ' or ',
    );
  }
  if (schema.type === 'array') {
    return [{ text: 'array of ' }, ...typeOf(spec, schema.items ?? {})];
  }
  if (schema.type === undefined) {
    return [{ text: schema.properties ? 'object' : 'any' }];
  }
  return [
    { text: schema.format ? `${schema.type} (${schema.format})` : schema.type },
  ];
}

/** What tells a variant of a union apart, for its label. */
function variantLabel(
  ref: string,
  target: Schema,
  mapping: Record<string, string>,
) {
  const key = Object.entries(mapping).find(([, to]) => to === ref)?.[0];
  const kind =
    key ??
    target.properties?.event?.const ??
    target.properties?.type?.const ??
    undefined;
  return typeof kind === 'string' ? kind : schemaName(ref);
}

/** What a schema is made of, for a reader to drill into. */
export function viewOf(
  spec: OpenApiDocument,
  schema: Schema,
  depth = 0,
): SchemaView {
  if (depth > MAX_DEPTH) return { kind: 'none' };
  if (schema.$ref) {
    return viewOf(spec, lookup(spec, schema.$ref) as Schema, depth + 1);
  }
  if (schema.contentSchema) return viewOf(spec, schema.contentSchema, depth);
  if (schema.type === 'array' && schema.items) {
    return viewOf(spec, schema.items, depth);
  }
  if (schema.oneOf) {
    // A value or null is the value.
    const options = schema.oneOf.filter((s) => s.type !== 'null');
    if (options.length === 1) return viewOf(spec, options[0]!, depth);
    const mapping = schema.discriminator?.mapping ?? {};
    const variants = options.flatMap((option): Variant[] => {
      if (!option.$ref) return [];
      const target = lookup(spec, option.$ref) as Schema;
      const label = variantLabel(option.$ref, target, mapping);
      const name = displayName(spec, option.$ref);
      return [
        {
          label,
          // Only where the name says more than the label.
          name: name.toLowerCase() === label.toLowerCase() ? undefined : name,
          description: target.description,
          view: viewOf(spec, target, depth + 1),
        },
      ];
    });
    if (variants.length > 0) return { kind: 'oneOf', variants };
  }
  // An object without properties has nothing to drill into.
  if (schema.properties && Object.keys(schema.properties).length > 0) {
    return {
      kind: 'object',
      fields: Object.entries(schema.properties).map(([name, property]) => {
        const target = property.$ref
          ? (lookup(spec, property.$ref) as Schema)
          : undefined;
        return {
          name,
          required: schema.required?.includes(name) ?? false,
          type: typeOf(spec, property),
          description: property.description ?? target?.description,
          nested: viewOf(spec, property, depth + 1),
          jsonText: property.contentSchema !== undefined,
        };
      }),
    };
  }
  return { kind: 'none' };
}

/** A body has one media type, whatever the version. */
const contentOf = <T>(content: Record<string, T> | undefined) =>
  Object.entries(content ?? {})[0];

function bodyOf(
  spec: OpenApiDocument,
  version: string,
  mediaType: string,
  object: MediaTypeObject,
): Body {
  const everyVersion = object.itemSchema ?? object.schema ?? {};
  const schema = schemaForVersion(everyVersion, version);
  const otherVersions =
    schema === everyVersion
      ? []
      : (everyVersion.anyOf ?? [])
          .filter((alternative) => alternative !== schema)
          .flatMap((alternative) => alternative['x-versions'] ?? []);
  const target = schema.$ref ? (lookup(spec, schema.$ref) as Schema) : schema;
  return {
    mediaType,
    stream: object.itemSchema !== undefined,
    name: schema.$ref ? displayName(spec, schema.$ref) : undefined,
    description: target.description,
    view: viewOf(spec, schema),
    otherVersions,
  };
}

const headerOf = (spec: OpenApiDocument, parameter: Parameter): Header => ({
  name: parameter.name,
  ...(parameter.in !== 'header' && { in: parameter.in }),
  required: parameter.required ?? false,
  type: typeOf(spec, parameter.schema ?? {}),
  description: parameter.description,
});

/** A parameter as it's sent in a version: the version header as that version. */
const inVersion = (parameter: Parameter, version: string): Parameter =>
  parameter.name === API_VERSION_HEADER
    ? { ...parameter, schema: { const: version }, example: version }
    : parameter;

/** The first example of a request body in a version, as its JSON. */
function exampleOf(
  spec: OpenApiDocument,
  version: string,
  object: MediaTypeObject,
) {
  const resolve = resolver(spec);
  return Object.values(object.examples ?? {})
    .map((example) => resolve(example))
    .find((example) => isForVersion(example, version))?.dataValue;
}

const shellQuote = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;

/** A curl command that makes the request, with the document's examples. */
function curlFor(options: {
  method: string;
  path: string;
  parameters: Parameter[];
  accept?: string;
  contentType?: string;
  stream: boolean;
  example?: unknown;
}) {
  const path = options.path.replace(/\{(\w+)\}/g, (_, name: string) => {
    const parameter = options.parameters.find(
      (p) => p.in === 'path' && p.name === name,
    );
    return parameter?.example !== undefined
      ? String(parameter.example)
      : `{${name}}`;
  });
  const lines = [
    `curl${options.method === 'GET' ? '' : ` --request ${options.method}`} "$API_URL${path}"`,
    `--header "Authorization: Bearer $ACCESS_TOKEN"`,
    ...options.parameters
      .filter((p) => p.in === 'header')
      .map((p) => `--header "${p.name}: ${String(p.example ?? '…')}"`),
    ...(options.accept ? [`--header "Accept: ${options.accept}"`] : []),
    ...(options.contentType
      ? [`--header "Content-Type: ${options.contentType}"`]
      : []),
    ...(options.stream ? ['--no-buffer'] : []),
    ...(options.example !== undefined
      ? [`--data ${shellQuote(JSON.stringify(options.example))}`]
      : []),
  ];
  return lines.join(' \\\n  ');
}

function operationView(
  spec: OpenApiDocument,
  version: string,
  path: string,
  method: string,
  pathItem: PathItem,
  operation: Operation,
): OperationView {
  const resolve = resolver(spec);
  const parameters = [
    ...(pathItem.parameters ?? []),
    ...(operation.parameters ?? []),
  ].map((p) => inVersion(resolve<Parameter>(p), version));

  const requestContent = contentOf(operation.requestBody?.content);
  const request =
    requestContent &&
    ([requestContent[0], resolve<MediaTypeObject>(requestContent[1])] as const);
  const responses = Object.entries(operation.responses).map(
    ([status, responseOrRef]): ResponseView => {
      const response = resolve<Response>(responseOrRef);
      const content = contentOf(response.content);
      return {
        status,
        summary: response.summary,
        description: response.description,
        headers: Object.entries(response.headers ?? {}).map(([name, h]) => {
          const header = resolve<Header & { schema?: Schema }>(h);
          return {
            name,
            required: header.required ?? false,
            type: typeOf(spec, header.schema ?? {}),
            description: header.description,
          };
        }),
        body: content
          ? bodyOf(
              spec,
              version,
              content[0],
              resolve<MediaTypeObject>(content[1]),
            )
          : undefined,
      };
    },
  );
  const success = responses.find((r) => r.status.startsWith('2'));
  const accept = success?.body?.mediaType;
  const stream = success?.body?.stream ?? false;

  const headers: Header[] = [
    ...parameters
      .filter((p) => p.in === 'header')
      .map((p) => headerOf(spec, p)),
    ...(accept
      ? [
          {
            name: 'Accept',
            required: false,
            type: [{ text: accept, code: true }],
            description: 'The media type of the response.',
          },
        ]
      : []),
    ...(request
      ? [
          {
            name: 'Content-Type',
            required: true,
            type: [{ text: request[0], code: true }],
            description: 'The media type of the request body.',
          },
        ]
      : []),
  ];

  return {
    id: operation.operationId,
    method: method.toUpperCase(),
    path,
    summary: operation.summary,
    description: operation.description,
    streams: stream,
    parameters: parameters
      .filter((p) => p.in === 'path' || p.in === 'query')
      .map((p) => headerOf(spec, p)),
    headers,
    requestBody: request
      ? bodyOf(spec, version, request[0], request[1])
      : undefined,
    responses,
    curl: curlFor({
      method: method.toUpperCase(),
      path,
      parameters,
      accept,
      contentType: request?.[0],
      stream,
      example: request ? exampleOf(spec, version, request[1]) : undefined,
    }),
  };
}

/** The requests of a version, grouped by the tag they're listed under. */
export function referenceFor(
  spec: OpenApiDocument,
  version: string,
): TagView[] {
  const tags = ((spec.tags ?? []) as Tag[]).filter((t) => t.kind !== 'badge');
  const paths = spec.paths as Record<string, PathItem>;
  const operations = Object.entries(paths).flatMap(([path, pathItem]) =>
    METHODS.filter((method) => pathItem[method]).map((method) => {
      const operation = pathItem[method] as Operation;
      return {
        // An operation is listed under the most specific tag it has, such
        // as Feedback rather than Messages.
        tag: tags.findLast((t) => operation.tags?.includes(t.name))?.name,
        view: operationView(spec, version, path, method, pathItem, operation),
      };
    }),
  );
  return tags
    .map((tag) => ({
      name: tag.name,
      description: tag.description,
      operations: operations
        .filter((o) => o.tag === tag.name)
        .map((o) => o.view),
    }))
    .filter((tag) => tag.operations.length > 0);
}

/** How a client authenticates, from the document's security scheme. */
export function authenticationOf(spec: OpenApiDocument): Authentication {
  const schemes = (
    spec.components as {
      securitySchemes?: Record<
        string,
        {
          description?: string;
          flows?: {
            clientCredentials?: {
              tokenUrl: string;
              scopes: Record<string, string>;
            };
          };
        }
      >;
    }
  ).securitySchemes;
  const scheme = Object.values(schemes ?? {})[0];
  const flow = scheme?.flows?.clientCredentials;
  return {
    description: scheme?.description,
    tokenUrl: flow?.tokenUrl,
    scopes: Object.entries(flow?.scopes ?? {}).map(([name, description]) => ({
      name,
      description,
    })),
  };
}
