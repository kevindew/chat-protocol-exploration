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

export const Block = named(
  'Block',
  z.discriminatedUnion('type', [TextBlock]).meta({
    description: md`
      A part of a message, of a \`type\`. Text is the only kind of block for
      now.
    `,
  }),
);
