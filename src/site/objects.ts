// Lays out the objects a version of the API accepts and returns, from the
// OpenAPI document, for a page that's easier to read than the reference.
//
// Each section starts from what the version's operations use and follows
// the document's references, so every object it reaches is documented once,
// in the first section to claim it, and linked to from everywhere else.
import {
  JSON_MEDIA_TYPE,
  STREAM_MEDIA_TYPE,
  withVersion,
} from '../lib/media-types.ts';
import { lookup, type OpenApiDocument } from '../lib/versions.ts';

export type Schema = {
  $ref?: string;
  type?: string | string[];
  const?: unknown;
  enum?: unknown[];
  format?: string;
  description?: string;
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  oneOf?: Schema[];
  contentSchema?: Schema;
  discriminator?: { mapping?: Record<string, string> };
};

/** A piece of a type, linking to where the page documents it if it does. */
export type TypePart = { text: string; href?: string; code?: boolean };

export type Field = {
  name: string;
  required: boolean;
  type: TypePart[];
  description?: string;
};

export type Entry = {
  /** The schema's name, which is also its anchor on the page. */
  id: string;
  title: string;
  description?: string;
  fields: Field[];
  /** For a schema that's one of several others, a link to each. */
  variants: TypePart[];
  /** Fields of which an object has exactly one. */
  exactlyOneOf: string[];
};

export type SectionKey =
  'input' | 'events' | 'messages' | 'blocks' | 'components';

export type Section = { key: SectionKey; entries: Entry[] };

type Paths = Record<
  string,
  Record<string, { requestBody?: Content; responses: Record<string, Content> }>
>;
type Content = { content: Record<string, { schema?: Schema; $ref?: string }> };
type MediaTypeObject = { schema?: Schema; itemSchema?: Schema };

const MESSAGES_PATH = '/agentic-chat/conversations/{conversationId}/messages';

// The order sections claim the objects they share. Blocks and components
// come first so text and fallbacks are documented with what's made of them.
const CLAIM_ORDER: SectionKey[] = [
  'blocks',
  'components',
  'input',
  'messages',
  'events',
];
const DISPLAY_ORDER: SectionKey[] = [
  'input',
  'events',
  'messages',
  'blocks',
  'components',
];

// The components the stream events still carry, until they're migrated to
// blocks (see NOTES.md).
const LEGACY_COMPONENTS = [
  'TextComponent',
  'StructuredComponent',
  'UnsupportedComponent',
];

const schemaName = (ref: string) => ref.split('/').at(-1)!;

/** The schemas each section starts from, for a version. */
function roots(spec: OpenApiDocument, version: string) {
  const resolve = <T>(node: T & { $ref?: string }): T =>
    node.$ref ? (lookup(spec, node.$ref) as T) : node;
  const messages = (spec.paths as Paths)[MESSAGES_PATH]!;
  const json = withVersion(JSON_MEDIA_TYPE, version);
  const stream = withVersion(STREAM_MEDIA_TYPE, version);

  const input = messages.post!.requestBody!.content[json]!.schema!;
  const events = resolve<MediaTypeObject>(
    messages.post!.responses['200']!.content[stream]!,
  ).itemSchema!;
  const page = resolve<Schema>(
    resolve<MediaTypeObject>(messages.get!.responses['200']!.content[json]!)
      .schema!,
  );
  const message = page.properties!.messages!.items!;
  const assistant = resolve<Schema>(message).discriminator!.mapping!.assistant!;
  const blocks = resolve<Schema>({ $ref: assistant }).properties!.blocks!
    .items!;
  const components: Schema = {
    oneOf: LEGACY_COMPONENTS.map((name) => ({
      $ref: `#/components/schemas/${name}`,
    })).filter((ref) => lookup(spec, ref.$ref) !== undefined),
  };

  return { input, events, messages: message, blocks, components };
}

const isDocumented = (schema: Schema) =>
  schema.properties !== undefined || schema.oneOf !== undefined;

/** The schemas a schema refers to, directly or through inline schemas. */
function references(schema: Schema): string[] {
  if (schema.$ref) return [schema.$ref];
  return [
    ...Object.values(schema.properties ?? {}),
    ...(schema.items ? [schema.items] : []),
    ...(schema.oneOf ?? []),
    ...(schema.contentSchema ? [schema.contentSchema] : []),
  ].flatMap(references);
}

/**
 * Which section documents each schema, in the order each section reaches
 * them: breadth first, so a union's variants come before what they use.
 */
function claim(spec: OpenApiDocument, version: string) {
  const owner = new Map<string, SectionKey>();
  const order: string[] = [];
  const seen = new Set<string>();
  const start = roots(spec, version);
  for (const key of CLAIM_ORDER) {
    const queue = references(start[key]);
    while (queue.length > 0) {
      const ref = queue.shift()!;
      const name = schemaName(ref);
      if (seen.has(ref)) continue;
      seen.add(ref);
      const schema = lookup(spec, ref) as Schema;
      if (isDocumented(schema)) {
        owner.set(name, key);
        order.push(ref);
      }
      queue.push(...references(schema));
    }
  }
  return { owner, order };
}

const code = (value: unknown): TypePart => ({
  text: JSON.stringify(value),
  code: true,
});

const joined = (parts: TypePart[][], separator: string) =>
  parts.flatMap((part, i) => (i === 0 ? part : [{ text: separator }, ...part]));

export function typeOf(
  spec: OpenApiDocument,
  schema: Schema,
  links: { documented: Set<string>; components: Map<string, string> },
  fieldName?: string,
): TypePart[] {
  if (schema.$ref) {
    const name = schemaName(schema.$ref);
    if (links.documented.has(name)) return [{ text: name, href: `#${name}` }];
    return typeOf(spec, lookup(spec, schema.$ref) as Schema, links);
  }
  if (schema.contentSchema) return typeOf(spec, schema.contentSchema, links);
  if (schema.const !== undefined) return [code(schema.const)];
  if (schema.enum) {
    // A component's kind links to the component, where the page has it.
    const value = (v: unknown): TypePart => {
      const id = fieldName === 'component' && links.components.get(String(v));
      return id ? { ...code(v), href: `#${id}` } : code(v);
    };
    return [
      { text: 'one of ' },
      ...joined(
        schema.enum.map((v) => [value(v)]),
        ', ',
      ),
    ];
  }
  if (schema.oneOf) {
    return joined(
      schema.oneOf.map((s) => typeOf(spec, s, links)),
      ' or ',
    );
  }
  if (Array.isArray(schema.type)) {
    return joined(
      schema.type.map((type) => typeOf(spec, { ...schema, type }, links)),
      ' or ',
    );
  }
  if (schema.type === 'array') {
    return [{ text: 'array of ' }, ...typeOf(spec, schema.items ?? {}, links)];
  }
  if (schema.type === undefined) return [{ text: 'any' }];
  return [
    { text: schema.format ? `${schema.type} (${schema.format})` : schema.type },
  ];
}

/** The fields of an object, with inline objects' fields after their own. */
function fieldsOf(
  spec: OpenApiDocument,
  schema: Schema,
  links: Parameters<typeof typeOf>[2],
  prefix = '',
): Field[] {
  return Object.entries(schema.properties ?? {}).flatMap(([name, property]) => {
    const inline = property.contentSchema ?? property;
    const nested = inline.type === 'array' ? inline.items : inline;
    // An object documented elsewhere on the page describes itself there.
    const named =
      property.$ref && !links.documented.has(schemaName(property.$ref))
        ? (lookup(spec, property.$ref) as Schema)
        : undefined;
    const field: Field = {
      name: prefix + name,
      required: schema.required?.includes(name) ?? false,
      type: typeOf(spec, property, links, name),
      description: property.description ?? named?.description,
    };
    const below =
      nested?.properties && !nested.$ref
        ? fieldsOf(
            spec,
            nested,
            links,
            `${prefix}${name}${inline.type === 'array' ? '[]' : ''}.`,
          )
        : [];
    return [field, ...below];
  });
}

const titleOf = (name: string, schema: Schema, key: SectionKey) => {
  const kind =
    key === 'events'
      ? schema.properties?.event?.const
      : key === 'components'
        ? schema.properties?.component?.const
        : key === 'blocks'
          ? (schema.properties?.dataBlockType?.const ??
            schema.properties?.type?.const)
          : undefined;
  return typeof kind === 'string' ? kind : name;
};

/** The sections of objects for a version, in the order they're read. */
export function objectSections(
  spec: OpenApiDocument,
  version: string,
): Section[] {
  const { owner, order } = claim(spec, version);
  const components = new Map(
    order
      .filter((ref) => owner.get(schemaName(ref)) === 'components')
      .flatMap((ref) => {
        const kind = (lookup(spec, ref) as Schema).properties?.component?.const;
        return typeof kind === 'string' ? [[kind, schemaName(ref)]] : [];
      }),
  );
  const links = { documented: new Set(owner.keys()), components };

  const entry = (ref: string): Entry => {
    const id = schemaName(ref);
    const schema = lookup(spec, ref) as Schema;
    const key = owner.get(id)!;
    // A oneOf either lists schemas to choose from or, without references,
    // says which fields an object has exactly one of.
    const choices = (schema.oneOf ?? []).filter((s) => s.$ref);
    const rules = (schema.oneOf ?? []).filter((s) => !s.$ref);
    return {
      id,
      title: titleOf(id, schema, key),
      description: schema.description,
      fields: choices.length > 0 ? [] : fieldsOf(spec, schema, links),
      exactlyOneOf: rules.flatMap((rule) => rule.required ?? []),
      variants: choices.map((variant) => {
        const name = schemaName(variant.$ref!);
        const target = lookup(spec, variant.$ref!) as Schema;
        return {
          text: titleOf(name, target, owner.get(name)!),
          href: `#${name}`,
        };
      }),
    };
  };

  return DISPLAY_ORDER.map((key) => ({
    key,
    entries: order
      .filter((ref) => owner.get(schemaName(ref)) === key)
      .map(entry),
  }));
}
