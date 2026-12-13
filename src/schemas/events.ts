// The events of a stream, which build the assistant message. Each event's `data` has a `type`, the same as the event's name,
// so it can be handled without the Server-Sent Event around it. Every
// name ends in `Event`, to tell events apart from the objects they carry.
import { z } from 'zod';
import { named, md, jsonText } from './registry.ts';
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
      invokeId: z.string().min(1).meta({
        description: "The invocation's id, as the agent gives it.",
      }),
    },
    md`
      The agent has been invoked with the end user's message, and the events
      that build the assistant message follow.
    `,
  ),
);

export const InvokeSucceededEvent = named(
  'InvokeSucceededEvent',
  streamEvent(
    'invokeSucceededEvent',
    {},
    md`
      The invocation succeeded, and the user message and assistant message are
      stored.
    `,
  ),
);

export const InvokeFailedEvent = named(
  'InvokeFailedEvent',
  streamEvent(
    'invokeFailedEvent',
    {
      reason: z.string().optional().meta({
        description: 'Why the invocation failed.',
      }),
      content: z.array(TextContent).optional().meta({
        description: 'Text to show the end user about the failure.',
      }),
    },
    md`
      The invocation failed. Blocks still open are not ended first, and
      nothing is stored: neither the user message nor the partial assistant
      message. The client can offer to send the message again.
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
      \`dataBlockDeltaEvent\` events until it ends.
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
export const dataBlockEvent = <T extends z.ZodType>(block: T) =>
  streamEvent(
    'dataBlockEvent',
    { block },
    md`
      A whole data block, sent at once rather than streamed, after the
      blocks started before it.
    `,
  );

export const DataBlockEvent = dataBlockEvent(DataBlock);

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
    build the assistant message, and ends with exactly one of
    \`invokeSucceededEvent\` or \`invokeFailedEvent\`.

    The assistant message's blocks are built in the order they start. A
    block is either sent whole, in a \`textBlockEvent\` or
    \`dataBlockEvent\`, or streamed: started, changed by deltas, then
    ended. Several can be open at once, told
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
  DataBlockEndedEvent,
  DataBlockEvent,
]);
