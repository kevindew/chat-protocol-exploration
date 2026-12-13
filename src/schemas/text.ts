// Text, as Markdown or plain.
import { z } from 'zod';
import { named, md } from './registry.ts';

export const TextContent = named(
  'TextContent',
  z
    .strictObject({
      type: z.literal('textContent'),
      content: z.string(),
      format: z.enum(['markdown', 'plain']).meta({
        description:
          'How to read `content`: as Markdown, or as plain text without formatting.',
      }),
    })
    .meta({
      description: md`
        A piece of text. More formats, such as text with citations, can be
        added in new versions.
      `,
    }),
);
