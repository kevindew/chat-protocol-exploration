// What messages are made of.
import { z } from 'zod';
import { named, md } from './registry.ts';
import { TextContent } from './text.ts';

/**
 * What every block has. Blocks extend it with their `type`, so it isn't
 * named in the document.
 */
export const BlockBase = z.strictObject({
  id: z.uuid().meta({ description: 'Assigned by the server.' }),
});

export const TextBlock = named(
  'TextBlock',
  BlockBase.extend({
    type: z.literal('textBlock'),
    content: z.array(TextContent).min(1),
  }).meta({ description: 'Text, in a user or assistant message.' }),
);

// Each kind of data block, such as a weather forecast, is expected to get
// its own schema, with its `dataBlockType` and a validated structure for
// `data`.
export const DataBlock = named(
  'DataBlock',
  BlockBase.extend({
    type: z.literal('dataBlock'),
    dataBlockType: z.string().meta({
      description: md`
        The kind of data block, such as \`weather\`. Will be the
        discriminator between the kinds of data block.
      `,
    }),
    data: z.unknown().meta({
      description:
        "The block's data. Will be constrained by the kind's schema.",
    }),
    fallbackContent: z
      .array(TextContent)
      .min(1)
      .meta({
        description: md`
          The block as text, for a client that can't show this kind of data
          block.
        `,
      }),
  }).meta({
    description: md`
      Structured data that a client renders as a component, such as a
      weather forecast, in an assistant message.
    `,
  }),
);

export const Block = named(
  'Block',
  z.discriminatedUnion('type', [TextBlock, DataBlock]).meta({
    description: md`
      A part of a message, of a \`type\`: text, or structured data that a
      client renders as a component.
    `,
  }),
);
