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

/** What every data block has, besides its kind and its data. */
function dataBlock<Kind extends string, Data extends z.ZodType>(
  dataBlockType: Kind,
  data: Data,
) {
  return BlockBase.extend({
    type: z.literal('dataBlock'),
    dataBlockType: z.literal(dataBlockType),
    data,
    fallbackContent: z
      .array(TextContent)
      .min(1)
      .meta({
        description: md`
          The block as text, for a client that can't show this kind of data
          block.
        `,
      }),
  });
}

export const GuardrailTriggeredDataBlock = named(
  'GuardrailTriggeredDataBlock',
  dataBlock('guardrailTriggered', z.strictObject({})).meta({
    description: 'Shows that a guardrail was triggered.',
  }),
);

export const OutOfScopeWarningDataBlock = named(
  'OutOfScopeWarningDataBlock',
  dataBlock('outOfScopeWarning', z.strictObject({})).meta({
    description:
      "Warns that the end user's question is outside what the assistant covers.",
  }),
);

export const SourcesSummaryDataBlock = named(
  'SourcesSummaryDataBlock',
  dataBlock(
    'sourcesSummary',
    z.strictObject({
      sources: z
        .array(z.strictObject({ url: z.url(), title: z.string() }))
        .min(1),
    }),
  ).meta({ description: 'The sources the message is based on.' }),
);

export const DataBlock = named(
  'DataBlock',
  z
    .discriminatedUnion('dataBlockType', [
      GuardrailTriggeredDataBlock,
      OutOfScopeWarningDataBlock,
      SourcesSummaryDataBlock,
    ])
    .meta({
      description: md`
        Structured data that a client renders as a component, in an
        assistant message. \`dataBlockType\` says which kind it is.
      `,
    }),
);

export const FallbackBlock = named(
  'FallbackBlock',
  BlockBase.extend({
    type: z.literal('fallbackBlock'),
    content: z.array(TextContent).min(1),
    reason: z.string().meta({
      description:
        'Why the server sent a fallback block in place of the block.',
    }),
  }).meta({
    description: md`
      Text the server sends in place of a block whose data isn't suitable
      for the client's version, such as a kind of data block the version
      doesn't have.
    `,
  }),
);

export const Block = named(
  'Block',
  z.discriminatedUnion('type', [TextBlock, DataBlock, FallbackBlock]).meta({
    description: md`
      A part of a message, of a \`type\`: text, structured data that a
      client renders as a component, or text in place of a block that isn't
      suitable for the client's version.
    `,
  }),
);
