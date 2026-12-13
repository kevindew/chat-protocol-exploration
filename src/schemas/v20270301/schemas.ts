// The schemas that differ in API version 2027-03-01, a speculative version
// exploring input components: single and multiple selects and
// confirmations, the end user's responses to them, and everything that holds them. Everything else is
// the same as in 2026-12-01, so this version uses its schemas.
import { z } from 'zod';
import { named, md } from '../registry.ts';
import { FallbackBlock, TextBlock, TextResponseBlock } from '../blocks.ts';
import {
  ConfirmationDataBlock,
  MultipleSelectDataBlock,
  SingleSelectDataBlock,
} from '../data-blocks.ts';
import { AssistantMessage, MessagesPage, UserMessage } from '../messages.ts';
import {
  ConfirmationResponseInput,
  MultipleSelectResponseInput,
  SingleSelectResponseInput,
  TextInput,
} from '../message-inputs.ts';
import * as events from '../events.ts';
import { DataBlocksV20261201 } from '../v20261201/schemas.ts';

export const ResponseInputsV20270301 = named(
  'ResponseInputsV20270301',
  z
    .discriminatedUnion('responseInputType', [
      SingleSelectResponseInput,
      MultipleSelectResponseInput,
      ConfirmationResponseInput,
    ])
    .meta({
      description: md`
        The end user's response to an interactive block, such as the option
        they chose. \`responseInputType\` is the \`dataBlockType\` of the block
        it responds to.
      `,
    }),
);

export const CreateMessageV20270301 = named(
  'CreateMessageV20270301',
  z.discriminatedUnion('type', [TextInput, ResponseInputsV20270301]).meta({
    description: md`
      A message from the end user: text they typed, or a response to an
      interactive block.
    `,
  }),
);

export const DataBlocksV20270301 = named(
  'DataBlocksV20270301',
  z
    .discriminatedUnion('dataBlockType', [
      ...DataBlocksV20261201.options,
      SingleSelectDataBlock,
      MultipleSelectDataBlock,
      ConfirmationDataBlock,
    ])
    .meta({
      description: md`
        The kinds of data block in version 2027-03-01: structured data that a
        client renders as a component, in an assistant message.
        \`dataBlockType\` says which kind it is.
      `,
    }),
);

export const BlocksV20270301 = named(
  'BlocksV20270301',
  z
    .discriminatedUnion('type', [TextBlock, DataBlocksV20270301, FallbackBlock])
    .meta({
      description: md`
        A part of an assistant message, of a \`type\`: text, structured data
        that a client renders as a component, or text in place of a block
        that isn't suitable for the client's version.
      `,
    }),
);

export const UserMessageV20270301 = named(
  'UserMessageV20270301',
  UserMessage.extend({
    blocks: z
      .array(z.discriminatedUnion('type', [TextBlock, TextResponseBlock]))
      .min(1)
      .meta({
        description: md`
          What the end user sent: one text block with the plain text they
          typed, or one text response block for a response.
        `,
      }),
  }).meta({ description: UserMessage.description }),
);

export const AssistantMessageV20270301 = named(
  'AssistantMessageV20270301',
  AssistantMessage.extend({
    blocks: z.array(BlocksV20270301).meta({
      description: "The message, as blocks in the order they're shown.",
    }),
  }).meta({ description: AssistantMessage.description }),
);

export const MessagesV20270301 = named(
  'MessagesV20270301',
  z
    .discriminatedUnion('messageType', [
      UserMessageV20270301,
      AssistantMessageV20270301,
    ])
    .meta({
      description:
        'A message in a conversation, from the end user or the assistant.',
    }),
);

export const MessagesPageV20270301 = named(
  'MessagesPageV20270301',
  MessagesPage.extend({
    messages: z.array(MessagesV20270301).max(100),
  }).meta({ description: MessagesPage.description }),
);

export const DataBlockStartedEventV20270301 = named(
  'DataBlockStartedEventV20270301',
  events.dataBlockStartedEvent(
    z.enum(
      DataBlocksV20270301.options.map(
        (option) => option.shape.dataBlockType.value,
      ),
    ),
  ),
);

export const DataBlockEventV20270301 = named(
  'DataBlockEventV20270301',
  events.dataBlockEvent(DataBlocksV20270301),
);

export const StreamEventV20270301 = named(
  'StreamEventV20270301',
  z
    .union([
      events.InvokeStartedEvent,
      events.InvokeSucceededEvent,
      events.InvokeFailedEvent,
      events.TextBlockStartedEvent,
      events.TextBlockDeltaEvent,
      events.TextBlockEndedEvent,
      events.TextBlockEvent,
      DataBlockStartedEventV20270301,
      events.DataBlockDeltaEvent,
      events.DataBlockEndedEvent,
      DataBlockEventV20270301,
    ])
    .meta(events.streamEventMeta),
);
