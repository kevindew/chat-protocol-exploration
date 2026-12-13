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

export const PlainTextContent = named(
  'PlainTextContent',
  z
    .strictObject({
      type: z.literal('textContent'),
      content: z.string().min(1).max(2000),
      format: z.literal('plain'),
    })
    .meta({
      description: 'Text without formatting, such as what the end user typed.',
    }),
);

export const Fallback = named(
  'Fallback',
  z
    .array(TextContent)
    .min(1)
    .meta({
      description: md`
        The component as text, for a client that can't show it, such as one
        on a version that doesn't have it.
      `,
    }),
);
