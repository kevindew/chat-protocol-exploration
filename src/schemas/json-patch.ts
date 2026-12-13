// Changes to JSON documents, as streams send them.
import { z } from 'zod';
import { named } from './registry.ts';

export const JsonPatchOperation = named(
  'JsonPatchOperation',
  z.strictObject({
    op: z.enum(['add', 'remove', 'replace', 'move', 'copy', 'test']),
    path: z.string().meta({
      description: 'A JSON Pointer (RFC 6901) to the place to change.',
    }),
    from: z
      .string()
      .meta({ description: 'A JSON Pointer to the value to move or copy.' })
      .optional(),
    value: z.unknown().optional(),
  }),
);

export const JsonPatch = named(
  'JsonPatch',
  z
    .array(JsonPatchOperation)
    .min(1)
    .meta({ description: 'A JSON Patch (RFC 6902) document.' }),
);
