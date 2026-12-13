// The schemas that differ in API version 2026-12-01: what a message can be
// made of, and the messages and pages that hold them, extending the bases
// in blocks.ts and messages.ts. Each version has its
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
import { AssistantMessage, MessagesPage, UserMessage } from '../messages.ts';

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

export const AssistantMessageV20261201 = named(
  'AssistantMessageV20261201',
  AssistantMessage.extend({
    blocks: z.array(BlocksV20261201).meta({
      description: "The message, as blocks in the order they're shown.",
    }),
  }).meta({ description: AssistantMessage.description }),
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
  MessagesPage.extend({
    messages: z.array(MessagesV20261201).max(100),
  }).meta({ description: MessagesPage.description }),
);
