// The messages in a conversation: what the end user sends, and the
// messages read back.
import { z } from 'zod';
import { named, md } from './registry.ts';
import { ResponseInput, TextInput } from './message-inputs.ts';
import { Feedback } from './feedback.ts';
import { TextBlock } from './blocks.ts';
import { BlocksV20261201 } from './versions/2026-12-01.ts';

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

// Could be extended with the end user's responses to interactive
// components, if they affect how the message is shown, and with state, for
// a block that's stateful and doesn't get its state from a URL.
export const AssistantMessageV20261201 = named(
  'AssistantMessageV20261201',
  z
    .strictObject({
      id: z.uuid(),
      type: z.literal('message'),
      messageType: z.literal('assistant'),
      receivedAt: z.iso.datetime().meta({
        description:
          'When the agent started the message, as `invokeStarted` says. Messages are listed in the order they were received.',
      }),
      firstOutputAt: z.iso.datetime().meta({
        description: 'When the first of the message was sent to the client.',
      }),
      createdAt: z.iso.datetime().meta({
        description:
          'When the message was stored, once the invocation succeeded.',
      }),
      updatedAt: z.iso.datetime().meta({
        description:
          'When the message last changed, such as when feedback was recorded. The same as `createdAt` until then.',
      }),
      blocks: z.array(BlocksV20261201).meta({
        description: "The message, as blocks in the order they're shown.",
      }),
      feedback: Feedback.nullable().meta({
        description:
          "The end user's reaction, or `null` if they haven't reacted.",
      }),
      feedbackUrl: z.string().nullable().meta({
        description:
          'The relative path to give feedback on this message, or `null` once it has feedback.',
      }),
    })
    .meta({
      description: md`
        A complete message from the assistant. Its blocks are fixed once the
        invocation succeeds.
      `,
    }),
);

export const MessagesV20261201 = named(
  'MessagesV20261201',
  z
    .discriminatedUnion('messageType', [UserMessage, AssistantMessageV20261201])
    .meta({
      description:
        'A message in a conversation, from the end user or the assistant.',
    }),
);

export const MessagesPageV20261201 = named(
  'MessagesPageV20261201',
  z
    .strictObject({
      messages: z.array(MessagesV20261201).max(100),
      earlierMessagesUrl: z.string().nullable().meta({
        description:
          'The relative path to the page before this one, or `null` at the start of the conversation.',
      }),
      laterMessagesUrl: z.string().nullable().meta({
        description:
          'The relative path to the page after this one, or `null` at the latest message.',
      }),
    })
    .meta({
      description:
        "Up to 100 of a conversation's messages, oldest first by `receivedAt`.",
    }),
);
