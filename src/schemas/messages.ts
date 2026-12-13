// The messages in a conversation: what the end user sends, and the messages
// read back. What the end user can send and what an assistant message can
// hold depend on the API version, so those are bases here, which each
// version extends or narrows: see v20261201/schemas.ts.
import { z } from 'zod';
import { md } from './registry.ts';
import { ResponseInput, TextInput } from './message-inputs.ts';
import { Block, TextBlock, TextResponseBlock } from './blocks.ts';
import { Feedback } from './feedback.ts';

/**
 * A message from the end user, in any version. Each version has its own
 * union of the inputs it accepts, so this one isn't named in the document.
 */
// Could be expanded with other kinds of input, such as several messages at
// once or file uploads, each a new type in the union.
export const CreateMessage = z.discriminatedUnion('type', [
  TextInput,
  ResponseInput,
]);

/**
 * A user message in any version. Each version extends it with the blocks
 * it has, so it isn't named in the document.
 *
 * Could be extended with the assistant's reactions to the message, such as
 * an emoji.
 */
export const UserMessage = z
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
    blocks: z
      .array(z.discriminatedUnion('type', [TextBlock, TextResponseBlock]))
      .min(1),
  })
  .meta({ description: 'A message from the end user.' });

/**
 * An assistant message in any version. Each version extends it with the
 * blocks it has, so it isn't named in the document.
 *
 * Could be extended with the end user's responses to interactive
 * components, if they affect how the message is shown, and with state, for
 * a block that's stateful and doesn't get its state from a URL.
 */
export const AssistantMessage = z
  .strictObject({
    id: z.uuid(),
    type: z.literal('message'),
    messageType: z.literal('assistant'),
    receivedAt: z.iso.datetime().meta({
      description:
        'When the agent started the message. Messages are listed in the order they were received.',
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
    blocks: z.array(Block).meta({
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
  });

/** A user or assistant message in any version, not named in the document. */
export const Message = z.discriminatedUnion('messageType', [
  UserMessage,
  AssistantMessage,
]);

/**
 * A page of messages in any version. Each version extends it with its
 * messages, so it isn't named in the document.
 */
export const MessagesPage = z
  .strictObject({
    messages: z.array(Message).max(100),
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
  });
