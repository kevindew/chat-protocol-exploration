// Text, as Markdown or plain.
import { z } from 'zod';
import { named, md } from './registry.ts';

export const PlainText = named(
  'PlainText',
  z
    .strictObject({
      type: z.literal('plain'),
      text: z.string().min(1).max(2000),
    })
    .meta({
      description: 'Text without formatting, such as what the end user typed.',
    }),
);

export const MarkdownText = named(
  'MarkdownText',
  z
    .strictObject({
      type: z.literal('markdown'),
      text: z.string().meta({ contentMediaType: 'text/markdown' }),
    })
    .meta({ description: 'Text written by the assistant, as Markdown.' }),
);

export const TextContent = named(
  'TextContent',
  z.discriminatedUnion('type', [MarkdownText, PlainText]).meta({
    description: md`
      A piece of text. More kinds, such as text with citations, can be
      added in new versions.
    `,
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
