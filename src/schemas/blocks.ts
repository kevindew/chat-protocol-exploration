// What messages are made of.
import { z } from 'zod';
import { named, md } from './registry.ts';
import { TextContent } from './text.ts';
import { BlockBase } from './block-base.ts';
import {
  GuardrailTriggeredDataBlock,
  OutOfScopeWarningDataBlock,
  SourcesSummaryDataBlock,
} from './data-blocks.ts';

export const TextBlock = named(
  'TextBlock',
  BlockBase.extend({
    type: z.literal('textBlock'),
    content: z.array(TextContent).min(1),
  }).meta({ description: 'Text, in a user or assistant message.' }),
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
