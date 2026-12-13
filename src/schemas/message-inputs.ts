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

// Speculative: a placeholder for the ways an end user can respond to an
// interactive component in a block, such as choosing an option. Each
// component that allows interaction is expected to have its own schema,
// with its `responseInputType` and a validated structure for `data`.
export const ResponseInput = named(
  'ResponseInput',
  MessageInputBase.extend({
    type: z.literal('responseInput'),
    responseInputType: z.string().meta({
      description:
        'The kind of response. Will be the discriminator between the kinds of response.',
    }),
    data: z.unknown().meta({
      description: "The response. Will be constrained by the kind's schema.",
    }),
  }).meta({
    description: md`
      Speculative: a placeholder for the end user's response to an
      interactive component in a block, such as the option they chose. Each
      component that allows interaction is expected to get its own schema,
      with its \`responseInputType\` and a validated structure for \`data\`.
    `,
  }),
);
