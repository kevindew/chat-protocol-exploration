// What messages are made of. Which blocks a message can have depends on the
// API version, so each version has its own union of them: see
// v20261201/schemas.ts.
import { z } from 'zod';
import { named, md } from './registry.ts';
import { TextContent } from './text.ts';

/**
 * What every block has. Blocks extend it with their `type`, so it isn't
 * named in the document.
 */
export const BlockBase = z.strictObject({ id: z.uuid() });

export const TextBlock = named(
  'TextBlock',
  BlockBase.extend({
    type: z.literal('textBlock'),
    content: z.array(TextContent).min(1),
  }).meta({ description: 'Text, in a user or assistant message.' }),
);

export const TextResponseBlock = named(
  'TextResponseBlock',
  BlockBase.extend({
    type: z.literal('textResponseBlock'),
    blockId: z.uuid().meta({
      description: 'The `id` of the block the end user responded to.',
    }),
    content: z.array(TextContent).min(1).meta({
      description: 'What the end user chose, as text.',
    }),
  }).meta({
    description: md`
      The end user's response to an interactive block, in a user message,
      as text.
    `,
  }),
);

/**
 * Structured data that a client renders as a component. Each kind of data
 * block, in data-blocks.ts, extends it with a `dataBlockType` and the shape
 * of its `data`, so it isn't named in the document.
 */
export const DataBlock = BlockBase.extend({
  type: z.literal('dataBlock'),
  dataBlockType: z.string(),
  data: z.unknown(),
  fallbackContent: z.array(TextContent).meta({
    description: md`
      The block as text, for a client that can't show this kind of data
      block. Empty if it has no text version.
    `,
  }),
});

export const FallbackBlock = named(
  'FallbackBlock',
  BlockBase.extend({
    type: z.literal('fallbackBlock'),
    content: z.array(TextContent).min(1),
    reason: z.string().meta({
      description: md`
        Why the server sent a fallback block in place of the block, for
        people rather than code, such as \`singleSelect dataBlockType not
available in version 2026-12-01\`.
      `,
    }),
  }).meta({
    description: md`
      Text the server sends in place of a block whose data isn't suitable
      for the client's version, such as a kind of data block the version
      doesn't have.
    `,
  }),
);

/**
 * A block in any version. Each version has its own union, with the kinds
 * of data block it has, so this one isn't named in the document.
 */
export const Block = z.discriminatedUnion('type', [
  TextBlock,
  DataBlock,
  FallbackBlock,
]);
