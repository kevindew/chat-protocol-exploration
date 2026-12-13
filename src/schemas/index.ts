// The API's schemas, defined with Zod. scripts/build-openapi.ts turns them
// into the OpenAPI document's `components.schemas`, in the order they're
// first imported.
export { schemas } from './registry.ts';
export * from './text.ts';
export * from './blocks.ts';
export * from './conversations.ts';
export * from './message-inputs.ts';
export * from './messages.ts';
export * from './feedback.ts';
export * from './json-patch.ts';
export * from './events.ts';
export * from './errors.ts';
// Not yet migrated to the API's current shapes and terms (see NOTES.md).
export * from './legacy/components.ts';
export * from './legacy/responses.ts';
export * from './legacy/events.ts';
