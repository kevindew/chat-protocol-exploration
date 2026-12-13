// An end user's conversations with the chat agent.
import { z } from 'zod';
import { named } from './registry.ts';
import { CreateTextMessage } from './messages.ts';

export const CreateConversation = named(
  'CreateConversation',
  z
    .strictObject({ message: CreateTextMessage.optional() })
    .meta({ description: 'The conversation to start.' }),
);

export const Conversation = named(
  'Conversation',
  z
    .strictObject({
      id: z.uuid().meta({ description: 'Assigned by the server.' }),
      type: z.literal('conversation'),
      createdAt: z.iso.datetime(),
      lastActivityAt: z.iso.datetime().meta({
        description:
          'When a message was last added, or when the conversation started if it has none.',
      }),
      messagesUrl: z.string().meta({
        description: "The relative path to the conversation's latest messages.",
      }),
    })
    .meta({ description: "An end user's conversation with the chat agent." }),
);
