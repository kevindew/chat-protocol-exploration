// Validates values against the schemas in an OpenAPI document.
import { Ajv2020, type ErrorObject } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import type { ServerSentEvent } from './event-stream.ts';
import { lookup, type OpenApiDocument } from './versions.ts';

// ajv-formats is CommonJS, so its default export arrives wrapped.
const addFormats =
  addFormatsModule as unknown as typeof addFormatsModule.default;

type Ref = { $ref: string };
type EventSchema = { properties: { event: { const: string } } };

export const REPLY_EVENT = '/components/schemas/ReplyEvent';

export function createSpecValidator(spec: OpenApiDocument) {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema(spec, 'spec');

  /** Validates against the schema at a JSON pointer, such as `/components/schemas/Message`. */
  const validate = (pointer: string, value: unknown): ErrorObject[] => {
    const validator = ajv.getSchema(`spec#${pointer}`);
    if (!validator) throw new Error(`No schema at ${pointer}`);
    return validator(value) ? [] : [...(validator.errors ?? [])];
  };

  const eventBranches = (lookup(spec, `#${REPLY_EVENT}`) as { oneOf: Ref[] })
    .oneOf;

  /**
   * Validates a reply stream event: its fields against the event schema,
   * then its JSON `data` against the schema for its kind of event.
   */
  const validateReplyEvent = (event: ServerSentEvent): ErrorObject[] => {
    const errors = validate(REPLY_EVENT, event);
    if (errors.length > 0) return errors;
    const branch = eventBranches.find(
      (b) =>
        (lookup(spec, b.$ref) as EventSchema).properties.event.const ===
        event.event,
    );
    return validate(
      `${branch?.$ref.slice(1)}/properties/data/contentSchema`,
      JSON.parse(event.data),
    );
  };

  return { validate, validateReplyEvent };
}

export type SpecValidator = ReturnType<typeof createSpecValidator>;

export const describeErrors = (errors: ErrorObject[]) =>
  errors.map((e) => `${e.instancePath || '/'} ${e.message}`).join('; ');
