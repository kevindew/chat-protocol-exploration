// Conversations, the messages in them and what clients send.
import { z } from 'zod';
import { named, md } from './registry.ts';
import { PlainTextContent } from './text.ts';
import { ComponentResponse, RecordedResponse } from './legacy/responses.ts';
import { Component, TextComponent } from './legacy/components.ts';

export const TextMessageInput = named(
  'TextMessageInput',
  z
    .strictObject({
      content: z
        .array(PlainTextContent)
        .min(1)
        .meta({ description: 'What the end user said, as plain text.' }),
    })
    .meta({ description: 'Text the end user typed.' }),
);

export const CreateConversation = named(
  'CreateConversation',
  z
    .strictObject({ message: TextMessageInput.optional() })
    .meta({ description: 'The conversation to start.' }),
);

export const ResponseMessageInput = named(
  'ResponseMessageInput',
  z.strictObject({ response: ComponentResponse }).meta({
    description: md`
      The end user's response to a component, such as the option they
      chose. The agent sees it as the end user's next turn. The stored
      user message has the response alone.
    `,
  }),
);

export const MessageInput = named(
  'MessageInput',
  z.union([TextMessageInput, ResponseMessageInput]).meta({
    description: md`
      A message from the end user: either text they typed, or a response to
      a component. A message is one or the other, never both.
    `,
  }),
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

export const Reaction = named('Reaction', z.enum(['positive', 'negative']));

export const Feedback = named(
  'Feedback',
  z
    .strictObject({ reaction: Reaction, createdAt: z.iso.datetime() })
    .meta({ description: "The end user's reaction to an assistant message." }),
);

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
      components: z
        .array(TextComponent)
        .min(1)
        .meta({
          description:
            'What the end user typed, as one text component with plain text.',
        })
        .optional(),
      response: ComponentResponse.meta({
        description: 'The response this message gave to a component.',
      }).optional(),
    })
    .meta({
      description: md`
        A message from the end user: text they typed, in \`components\`, or a
        response to a component, in \`response\`. A message has one or the
        other, never both.
      `,
      oneOf: [{ required: ['components'] }, { required: ['response'] }],
    }),
);

export const AssistantMessage = named(
  'AssistantMessage',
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
          'When the message last changed, such as when a response or feedback was recorded. The same as `createdAt` until then.',
      }),
      components: z.array(Component).meta({
        description: "The message, as components in the order they're shown.",
      }),
      responses: z
        .array(RecordedResponse)
        .meta({
          description: md`
            The end user's responses to this message's components, oldest
            first. A component can be responded to more than once: its
            latest response, by \`createdAt\`, is the current one.

            Left out when there are none.
          `,
        })
        .optional(),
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
        A complete message from the assistant. Its components are fixed once
        the invocation succeeds. Responses to them are recorded in
        \`responses\`.
      `,
    }),
);

export const Message = named(
  'Message',
  z.discriminatedUnion('messageType', [UserMessage, AssistantMessage]).meta({
    description:
      'A message in a conversation, from the end user or the assistant.',
  }),
);

export const MessagesPage = named(
  'MessagesPage',
  z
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
    }),
);

export const NewFeedback = named(
  'NewFeedback',
  z.strictObject({ reaction: Reaction }),
);
