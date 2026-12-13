// The schemas that differ in API version 2026-12-01: what a message can be
// made of, and the messages and pages that hold them. Each version has its
// own union of the kinds of data block it supports, so a later version can
// add kinds without changing what an earlier version's clients are sent:
// the server sends them a fallback block in place of a kind their version
// doesn't have.
import { z } from 'zod';
import { named, md } from '../registry.ts';
import { FallbackBlock, TextBlock } from '../blocks.ts';
import {
  GuardrailTriggeredDataBlock,
  OutOfScopeWarningDataBlock,
  SourcesSummaryDataBlock,
} from '../data-blocks.ts';
import { UserMessage } from '../messages.ts';
import { Feedback } from '../feedback.ts';

export const DataBlocksV20261201 = named(
  'DataBlocksV20261201',
  z
    .discriminatedUnion('dataBlockType', [
      GuardrailTriggeredDataBlock,
      OutOfScopeWarningDataBlock,
      SourcesSummaryDataBlock,
    ])
    .meta({
      description: md`
        The kinds of data block in version 2026-12-01: structured data that a
        client renders as a component, in an assistant message.
        \`dataBlockType\` says which kind it is.
      `,
    }),
);

export const BlocksV20261201 = named(
  'BlocksV20261201',
  z
    .discriminatedUnion('type', [TextBlock, DataBlocksV20261201, FallbackBlock])
    .meta({
      description: md`
        A part of a message, of a \`type\`: text, structured data that a
        client renders as a component, or text in place of a block that
        isn't suitable for the client's version.
      `,
    }),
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
