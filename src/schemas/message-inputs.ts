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

/**
 * What every response to an interactive block has. Each kind extends it
 * with the `dataBlockType` of the block it responds to as
 * `responseInputType`, and the shape of its `data`, so it isn't named in
 * the document.
 */
export const ResponseInput = MessageInputBase.extend({
  type: z.literal('responseInput'),
  responseInputType: z.string(),
  blockId: z.uuid().meta({
    description: md`
      The \`id\` of the block the end user is responding to. It must be on
      the conversation's latest assistant message, and not already have a
      response.
    `,
  }),
  data: z.unknown(),
});

export const SingleSelectResponseInput = named(
  'SingleSelectResponseInput',
  ResponseInput.extend({
    responseInputType: z.literal('singleSelect'),
    data: z.strictObject({
      optionId: z.string().min(1).meta({
        description: 'The `id` of the option the end user chose.',
      }),
    }),
  }).meta({
    description: "The end user's choice in a single select.",
  }),
);

export const MultipleSelectResponseInput = named(
  'MultipleSelectResponseInput',
  ResponseInput.extend({
    responseInputType: z.literal('multipleSelect'),
    data: z.strictObject({
      optionIds: z
        .array(z.string().min(1))
        .min(1)
        .meta({
          uniqueItems: true,
          description: md`
            The \`id\`s of the options the end user chose. An exclusive
            option must be the only one.
          `,
        }),
    }),
  }).meta({
    description: "The end user's choices in a multiple select.",
  }),
);

export const ConfirmationResponseInput = named(
  'ConfirmationResponseInput',
  ResponseInput.extend({
    responseInputType: z.literal('confirmation'),
    data: z.strictObject({
      confirmed: z.boolean().meta({
        description: 'Whether the end user confirmed.',
      }),
    }),
  }).meta({
    description: "The end user's answer to a confirmation.",
  }),
);
