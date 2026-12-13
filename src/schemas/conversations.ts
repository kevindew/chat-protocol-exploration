// An end user's conversations with the chat agent.
import { z } from 'zod';
import { named } from './registry.ts';
import { TextMessageInput } from './messages.ts';
import { idempotencyKey } from './message-inputs.ts';

export const CreateConversation = named(
  'CreateConversation',
  z
    .strictObject({
      idempotencyKey: idempotencyKey.optional(),
      message: TextMessageInput.optional(),
    })
    .meta({ description: 'The conversation to start.' }),
);

export const Conversation = named(
  'Conversation',
  z
    .strictObject({
      id: z.uuid().meta({ description: 'Assigned by the server.' }),
      type: z.literal('conversation'),
      createdAt: z.iso.datetime(),
      lastMessageAt: z.iso.datetime().nullable().meta({
        description:
          "The `receivedAt` of the conversation's latest message, or `null` if it has no messages.",
      }),
      messagesUrl: z.string().meta({
        description: "The relative path to the conversation's latest messages.",
      }),
    })
    .meta({ description: "An end user's conversation with the chat agent." }),
);
