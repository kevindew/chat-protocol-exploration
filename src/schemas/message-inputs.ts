// What the end user sends as a message.
import { z } from 'zod';
import { named, md } from './registry.ts';

export const idempotencyKey = z.uuid().meta({
  description: md`
    A key the client makes for the request, so that if it sends the request
    again, such as after a lost connection, the API acts on it only once.
  `,
});

/**
 * What every input has. Inputs extend it with their `type`, so it isn't
 * named in the document.
 */
export const MessageInputBase = z.strictObject({
  idempotencyKey: idempotencyKey.optional(),
});

export const TextInput = named(
  'TextInput',
  MessageInputBase.extend({
    type: z.literal('textInput'),
    content: z.string().min(1).max(2000),
    format: z.literal('plain').default('plain').meta({
      description: 'Always plain text, without formatting.',
    }),
  }).meta({ description: 'Text the end user typed.' }),
);
