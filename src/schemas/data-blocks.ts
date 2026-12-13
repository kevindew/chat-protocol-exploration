// The kinds of data block, each extending DataBlock. Which of them a
// message can have depends on the API version: see v20261201/schemas.ts.
import { z } from 'zod';
import { named, md } from './registry.ts';
import { DataBlock } from './blocks.ts';

export const GuardrailTriggeredDataBlock = named(
  'GuardrailTriggeredDataBlock',
  DataBlock.extend({
    dataBlockType: z.literal('guardrailTriggered'),
    data: z.strictObject({}),
  }).meta({ description: 'Shows that a guardrail was triggered.' }),
);

export const OutOfScopeWarningDataBlock = named(
  'OutOfScopeWarningDataBlock',
  DataBlock.extend({
    dataBlockType: z.literal('outOfScopeWarning'),
    data: z.strictObject({}),
  }).meta({
    description:
      "Warns that the end user's question is outside what the assistant covers.",
  }),
);

export const SourcesSummaryDataBlock = named(
  'SourcesSummaryDataBlock',
  DataBlock.extend({
    dataBlockType: z.literal('sourcesSummary'),
    data: z.strictObject({
      sources: z
        .array(z.strictObject({ url: z.url(), title: z.string() }))
        .min(1),
    }),
  }).meta({ description: 'The sources the message is based on.' }),
);

/**
 * An option the end user can choose in a select. Each kind of select uses
 * or extends it, so it isn't named in the document.
 */
const SelectOption = z.strictObject({
  id: z.string().min(1).meta({ description: 'Unique within the block.' }),
  label: z.string().min(1),
  hint: z.string().min(1).optional(),
});

export const SingleSelectDataBlock = named(
  'SingleSelectDataBlock',
  DataBlock.extend({
    dataBlockType: z.literal('singleSelect'),
    data: z.strictObject({
      prompt: z.string().min(1),
      options: z.array(SelectOption).min(2),
    }),
  }).meta({
    description: md`
      A question the end user answers by choosing one option. The client
      sends their choice as a \`singleSelect\` response input.
    `,
    examples: [
      {
        id: '7f2b9d41-3a6c-4e8b-9d05-6c1e8a4f2b73',
        type: 'dataBlock',
        dataBlockType: 'singleSelect',
        data: {
          prompt: 'Which of these describes you?',
          options: [
            { id: 'employed', label: 'Employed' },
            {
              id: 'selfEmployed',
              label: 'Self-employed',
              hint: 'You run your own business',
            },
            { id: 'notWorking', label: 'Not working' },
          ],
        },
        fallbackContent: [
          {
            type: 'textContent',
            format: 'markdown',
            text: 'Which of these describes you?\n\n- Employed\n- Self-employed: you run your own business\n- Not working',
          },
        ],
      },
    ],
  }),
);
