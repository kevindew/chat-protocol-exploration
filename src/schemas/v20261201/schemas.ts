// The schemas that differ in API version 2026-12-01: what a message can be
// made of, the messages and pages that hold them, and the stream events
// that build them, extending the bases in blocks.ts, messages.ts and
// events.ts. Each version has its own union of the kinds
// of data block it supports, so a later version can add kinds without
// changing what an earlier version's clients are sent: the server sends
// them a fallback block in place of a kind their version doesn't have.
import { z } from 'zod';
import { named, md } from '../registry.ts';
import { FallbackBlock, TextBlock } from '../blocks.ts';
import {
  GuardrailTriggeredDataBlock,
  OutOfScopeWarningDataBlock,
  SourcesSummaryDataBlock,
} from '../data-blocks.ts';
import { AssistantMessage, MessagesPage, UserMessage } from '../messages.ts';
import { TextInput } from '../message-inputs.ts';
import * as events from '../events.ts';

export const CreateMessageV20261201 = named(
  'CreateMessageV20261201',
  z.discriminatedUnion('type', [TextInput]).meta({
    description: 'A message from the end user: text they typed.',
  }),
);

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

export const UserMessageV20261201 = named(
  'UserMessageV20261201',
  UserMessage.extend({
    blocks: z.array(TextBlock).min(1).meta({
      description:
        'What the end user typed, as one text block with plain text.',
    }),
  }).meta({ description: UserMessage.description }),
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
    .discriminatedUnion('messageType', [
      UserMessageV20261201,
      AssistantMessageV20261201,
    ])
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

export const DataBlockStartedEventV20261201 = named(
  'DataBlockStartedEventV20261201',
  events.dataBlockStartedEvent(
    z.enum(
      DataBlocksV20261201.options.map(
        (option) => option.shape.dataBlockType.value,
      ),
    ),
  ),
);

export const DataBlockEventV20261201 = named(
  'DataBlockEventV20261201',
  events.dataBlockEvent(DataBlocksV20261201),
);

export const StreamEventV20261201 = named(
  'StreamEventV20261201',
  z
    .union([
      events.InvokeStartedEvent,
      events.InvokeSucceededEvent,
      events.InvokeFailedEvent,
      events.TextBlockStartedEvent,
      events.TextBlockDeltaEvent,
      events.TextBlockEndedEvent,
      events.TextBlockEvent,
      DataBlockStartedEventV20261201,
      events.DataBlockDeltaEvent,
      events.DataBlockEndedEvent,
      DataBlockEventV20261201,
    ])
    .meta(events.streamEventMeta),
);
