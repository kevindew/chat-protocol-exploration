// The messages in a conversation: what the end user sends, and their
// message read back. The assistant's message depends on the API version:
// see v20261201/schemas.ts.
import { z } from 'zod';
import { named, md } from './registry.ts';
import { ResponseInput, TextInput } from './message-inputs.ts';
import { TextBlock } from './blocks.ts';

// Could be expanded with other kinds of input, such as several messages at
// once or file uploads, each a new type in the union.
export const CreateMessage = named(
  'CreateMessage',
  z.discriminatedUnion('type', [TextInput, ResponseInput]).meta({
    description: md`
      A message from the end user: text they typed, or a response to an
      interactive component.
    `,
  }),
);

// Could be extended with the assistant's reactions to the message, such as
// an emoji.
export const UserMessage = named(
  'UserMessage',
  z
    .strictObject({
      id: z.uuid(),
      type: z.literal('message'),
      messageType: z.literal('user'),
      receivedAt: z.iso.datetime().meta({
        description:
          'When the message reached the API. Messages are listed in the order they were received.',
      }),
      createdAt: z.iso.datetime().meta({
        description:
          'When the message was stored, once the invocation it started succeeded.',
      }),
      blocks: z.array(TextBlock).min(1).meta({
        description:
          'What the end user typed, as one text block with plain text.',
      }),
    })
    .meta({ description: 'A message from the end user.' }),
);
