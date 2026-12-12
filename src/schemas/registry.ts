// What the schemas need to become the OpenAPI document's: a name for each
// one the document gives a name, and ways to say what JSON Schema has words
// for and Zod doesn't.
import { z } from 'zod';

/** The schemas the document names, under `components.schemas`. */
export const schemas = z.registry<{ id: string }>();

/** Names a schema in the document. Uses of it become a `$ref`. */
export function named<T extends z.ZodType>(id: string, schema: T): T {
  schemas.add(schema, { id });
  return schema;
}

/** Marks JSON sent as text, such as a stream event's `data`. */
export const JSON_TEXT = 'x-json-text';

/**
 * JSON sent as text: the document gives it as a string with a
 * `contentSchema`. Its type is the parsed value.
 */
export const jsonText = <T extends z.ZodType>(schema: T) =>
  schema.meta({ [JSON_TEXT]: true });

/**
 * Text written over several lines in the source, without the indentation
 * it's written at, so long descriptions can be laid out readably.
 */
export function md(strings: TemplateStringsArray, ...values: unknown[]) {
  const text = String.raw({ raw: strings }, ...values).replace(
    /^\n|\n\s*$/g,
    '',
  );
  const indents = text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => line.match(/^ */)![0].length);
  const indent = Math.min(...indents);
  return text
    .split('\n')
    .map((line) => line.slice(indent))
    .join('\n');
}
