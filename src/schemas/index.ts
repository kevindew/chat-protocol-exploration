// The API's schemas, defined with Zod. scripts/build-openapi.ts turns them
// into the OpenAPI document's `components.schemas`, in the order they're
// first imported.
export { schemas } from './registry.ts';
export * from './text.ts';
export * from './blocks.ts';
export * from './data-blocks.ts';
export * from './conversations.ts';
export * from './message-inputs.ts';
export * from './messages.ts';
export * from './feedback.ts';
export * from './json-patch.ts';
export * from './events.ts';
export * from './errors.ts';
// What differs in each API version.
export * from './v20261201/schemas.ts';
export * from './v20270301/schemas.ts';
