// The events of a stream, and what they carry besides the assistant
// message. Each event's `data` has a `type`, the same as the event's name,
// so it can be handled without the Server-Sent Event around it. Every
// name ends in `Event`, to tell events apart from the objects they carry.
import { z } from 'zod';
import { named, md, jsonText } from './registry.ts';
import { ApiError } from './errors.ts';
import { JsonPatch } from './json-patch.ts';
import { TextContent } from './text.ts';
import { DataBlock, TextBlock } from './blocks.ts';

/**
 * A stream event: `event` names it, and `data` is a JSON document with a
 * `type` of the same name and the fields given.
 */
function streamEvent<N extends string, S extends z.ZodRawShape>(
  name: N,
  shape: S,
  description: string,
) {
  return z
    .object({
      event: z.literal(name),
      data: jsonText(z.strictObject({ type: z.literal(name), ...shape })),
    })
    .meta({ description });
}

const blockId = z.uuid().meta({ description: "The block's `id`." });

export const InvokeStartedEvent = named(
  'InvokeStartedEvent',
  streamEvent(
    'invokeStartedEvent',
    {
      messageId: z.uuid().meta({ description: "The assistant message's id." }),
      receivedAt: z.iso.datetime().meta({
        description: 'When the agent started the message, its `receivedAt`.',
      }),
    },
    md`
      The agent has been invoked with the end user's message and has started
      the assistant message. The user message is recorded with it if the
      invocation succeeds.
    `,
  ),
);

export const InvokeSucceededEvent = named(
  'InvokeSucceededEvent',
  streamEvent(
    'invokeSucceededEvent',
    {
      messageId: z.uuid(),
      feedbackUrl: z.string().meta({
        description: 'The relative path to give feedback on the message.',
      }),
      firstOutputAt: z.iso.datetime().meta({
        description:
          'When the first of the assistant message was sent, its `firstOutputAt`.',
      }),
      createdAt: z.iso.datetime().meta({
        description:
          "When the messages were stored, their `createdAt`. It's also the assistant message's `updatedAt`.",
      }),
    },
    md`
      The invocation succeeded, and the user message and assistant message are
      stored, with the times in \`data\`. From here the assistant message can be
      given feedback, at \`feedbackUrl\`.
    `,
  ),
);

export const InvokeFailedEvent = named(
  'InvokeFailedEvent',
  streamEvent(
    'invokeFailedEvent',
    ApiError.shape,
    md`
      The invocation failed, for the reason in \`error\`. Blocks still open
      are not ended first, and nothing is stored: neither the user message
      nor the partial assistant message. The client can offer to send the
      message again.
    `,
  ),
);

export const TextBlockStartedEvent = named(
  'TextBlockStartedEvent',
  streamEvent(
    'textBlockStartedEvent',
    {
      blockId,
      format: TextContent.shape.format.meta({
        description: 'The format of the text content the deltas add to.',
      }),
    },
    md`
      A text block has started, after the blocks started before it. Its text
      arrives in \`textBlockDeltaEvent\` events.
    `,
  ),
);

export const TextBlockDeltaEvent = named(
  'TextBlockDeltaEvent',
  streamEvent(
    'textBlockDeltaEvent',
    {
      blockId,
      delta: z.string().min(1),
      format: TextContent.shape.format.optional(),
    },
    md`
      The next piece of a text block's text, added to the end of its last
      text content. A \`format\` different from the last text content's
      starts a new text content in that format.
    `,
  ),
);

export const TextBlockEndedEvent = named(
  'TextBlockEndedEvent',
  streamEvent(
    'textBlockEndedEvent',
    { blockId },
    'The text block is complete.',
  ),
);

export const TextBlockEvent = named(
  'TextBlockEvent',
  streamEvent(
    'textBlockEvent',
    { block: TextBlock },
    md`
      A whole text block, sent at once rather than streamed, after the
      blocks started before it.
    `,
  ),
);

/**
 * A data block has started. Each version has its own, with the kinds of
 * data block it has as `dataBlockType`, so this one isn't named in the
 * document.
 */
export const dataBlockStartedEvent = (dataBlockType: z.ZodType<string>) =>
  streamEvent(
    'dataBlockStartedEvent',
    {
      blockId,
      dataBlockType: dataBlockType.meta({
        description: 'The kind of data block.',
      }),
      data: z.unknown().optional(),
      fallbackContent: z.array(TextContent).optional(),
    },
    md`
      A data block has started, after the blocks started before it.
      \`data\` and \`fallbackContent\` are where it starts: an empty object
      and an empty array if left out. They're built up by
      \`dataBlockDeltaEvent\` and \`dataBlockSnapshotEvent\` events until it
      ends.
    `,
  );

export const DataBlockStartedEvent = dataBlockStartedEvent(z.string());

export const DataBlockDeltaEvent = named(
  'DataBlockDeltaEvent',
  streamEvent(
    'dataBlockDeltaEvent',
    {
      blockId,
      patch: JsonPatch.optional().meta({
        description: "A JSON Patch (RFC 6902) to apply to the block's `data`.",
      }),
      fallbackContentDelta: z
        .string()
        .min(1)
        .optional()
        .meta({
          description: md`
            Text to add to the end of the block's last fallback content,
            starting a markdown one if it has none.
          `,
        }),
    },
    'A change to a data block.',
  ),
);

export const DataBlockSnapshotEvent = named(
  'DataBlockSnapshotEvent',
  streamEvent(
    'dataBlockSnapshotEvent',
    { blockId, data: z.unknown() },
    "The whole of a data block's `data`, replacing what it had.",
  ),
);

export const DataBlockEndedEvent = named(
  'DataBlockEndedEvent',
  streamEvent(
    'dataBlockEndedEvent',
    { blockId },
    'The data block is complete.',
  ),
);

/**
 * A whole data block. Each version has its own, with the kinds of data
 * block it has, so this one isn't named in the document.
 */
export const dataBlockEvent = (block: z.ZodType) =>
  streamEvent(
    'dataBlockEvent',
    { block },
    md`
      A whole data block, sent at once rather than streamed, after the
      blocks started before it.
    `,
  );

export const DataBlockEvent = dataBlockEvent(DataBlock);

export const StatusActivity = named(
  'StatusActivity',
  z
    .strictObject({
      activityId: z.uuid(),
      type: z.literal('status'),
      data: z.strictObject({ text: z.string().min(1) }).nullable(),
    })
    .meta({
      description:
        'What the agent is doing, in words, such as "Searching guidance".',
      examples: [
        {
          activityId: '2c8e4f1a-6b3d-4a97-8e25-1f0d9c7b3a64',
          type: 'status',
          data: { text: 'Searching guidance' },
        },
      ],
    }),
);

export const Activity = named(
  'Activity',
  z
    .discriminatedUnion('type', [StatusActivity])
    .meta({ description: 'Something the agent is doing, of a `type`.' }),
);

export const ActivitySnapshotEvent = named(
  'ActivitySnapshotEvent',
  streamEvent(
    'activitySnapshotEvent',
    { activity: Activity },
    md`
      What the agent is doing, such as searching, for the client to show while
      it waits. The activity replaces any with the same \`activityId\`; one with
      \`data\` of \`null\` clears it. Activities aren't part of the assistant
      message.
    `,
  ),
);

export const ActivityDeltaEvent = named(
  'ActivityDeltaEvent',
  streamEvent(
    'activityDeltaEvent',
    { activityId: z.uuid(), patch: JsonPatch },
    "A change to an activity's `data`, as a JSON Patch (RFC 6902).",
  ),
);

export const ConversationMetadata = named(
  'ConversationMetadata',
  z
    .strictObject({
      type: z.literal('conversation'),
      data: z.strictObject({
        conversationId: z.uuid(),
        createdAt: z.iso.datetime(),
      }),
    })
    .meta({
      description: md`
        The conversation was stored. Only sent when starting one, just
        before \`invokeSucceededEvent\`.
      `,
    }),
);

export const Metadata = named(
  'Metadata',
  z
    .discriminatedUnion('type', [ConversationMetadata])
    .meta({ description: 'Information about a stream, of a `type`.' }),
);

export const MetadataEvent = named(
  'MetadataEvent',
  streamEvent(
    'metadataEvent',
    { metadata: Metadata },
    "Information about the stream that isn't part of a message.",
  ),
);

/**
 * What a union of stream events says in the document: what a stream is,
 * and the shape every event has, so it's on the union as well as on each
 * event.
 */
export const streamEventMeta = {
  description: md`
    One Server-Sent Event of a stream. \`event\` names the kind of event
    and \`data\` holds a JSON document for it, whose \`type\` is the same as
    \`event\`.

    A stream follows one invocation of the agent with the end user's
    message. It opens with \`invokeStartedEvent\`, then the events that
    build the assistant message and show the agent's activity, and ends
    with exactly one of \`invokeSucceededEvent\` or \`invokeFailedEvent\`.
    \`metadataEvent\` events can come just before \`invokeSucceededEvent\`,
    such as the new conversation when starting one.

    The assistant message's blocks are built in the order they start. A
    block is either sent whole, in a \`textBlockEvent\` or
    \`dataBlockEvent\`, or streamed: started, changed by deltas (and, for a
    data block, snapshots), then ended. Several can be open at once, told
    apart by \`blockId\`.

    Clients should ignore events with an \`event\` they don't recognise, so
    new kinds can be added without breaking them.
  `,
  type: 'object',
  required: ['event', 'data'],
  properties: {
    event: { type: 'string' },
    data: { type: 'string', contentMediaType: 'application/json' },
  },
};

/**
 * An event in any version. Each version has its own union, with the kinds
 * of data block it has, so this one isn't named in the document.
 */
export const StreamEvent = z.union([
  InvokeStartedEvent,
  InvokeSucceededEvent,
  InvokeFailedEvent,
  TextBlockStartedEvent,
  TextBlockDeltaEvent,
  TextBlockEndedEvent,
  TextBlockEvent,
  DataBlockStartedEvent,
  DataBlockDeltaEvent,
  DataBlockSnapshotEvent,
  DataBlockEndedEvent,
  DataBlockEvent,
  ActivitySnapshotEvent,
  ActivityDeltaEvent,
  MetadataEvent,
]);
