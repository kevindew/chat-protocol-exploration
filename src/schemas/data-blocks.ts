// The kinds of data block, the subtypes of DataBlock in blocks.ts.
import { z } from 'zod';
import { named, md } from './registry.ts';
import { TextContent } from './text.ts';
import { BlockBase } from './block-base.ts';

/** What every data block has, besides its kind and its data. */
function dataBlock<Kind extends string, Data extends z.ZodType>(
  dataBlockType: Kind,
  data: Data,
) {
  return BlockBase.extend({
    type: z.literal('dataBlock'),
    dataBlockType: z.literal(dataBlockType),
    data,
    fallbackContent: z.array(TextContent).meta({
      description: md`
        The block as text, for a client that can't show this kind of data
        block. Empty if it has no text version.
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
