// The kinds of data block, each extending DataBlock. Which of them a
// message can have depends on the API version: see v20261201/schemas.ts.
import { z } from 'zod';
import { named, md } from './registry.ts';
import { DataBlock } from './blocks.ts';
import { TextContent } from './text.ts';

export const GuardrailTriggeredDataBlock = named(
  'GuardrailTriggeredDataBlock',
  DataBlock.extend({
    dataBlockType: z.literal('guardrailTriggered'),
    data: z.strictObject({
      content: z.array(TextContent).min(1).meta({
        description: 'What to tell the end user.',
      }),
    }),
  }).meta({ description: 'Shows that a guardrail was triggered.' }),
);

export const OutOfScopeWarningDataBlock = named(
  'OutOfScopeWarningDataBlock',
  DataBlock.extend({
    dataBlockType: z.literal('outOfScopeWarning'),
    data: z.strictObject({
      content: z.array(TextContent).min(1).meta({
        description: 'What to tell the end user.',
      }),
    }),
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

export const MultipleSelectDataBlock = named(
  'MultipleSelectDataBlock',
  DataBlock.extend({
    dataBlockType: z.literal('multipleSelect'),
    data: z.strictObject({
      prompt: z.string().min(1),
      options: z
        .array(
          SelectOption.extend({
            exclusive: z
              .boolean()
              .optional()
              .meta({
                description: md`
                  Choosing this option clears the others, as with "None of
                  these". A response can't choose it with other options.
                `,
              }),
          }),
        )
        .min(2),
    }),
  }).meta({
    description: md`
      A question the end user answers by choosing one or more options. The
      client sends their choice as a \`multipleSelect\` response input.
    `,
    examples: [
      {
        id: '2a9f5c83-6e1b-4d07-8c4a-3b7e9d1f6a52',
        type: 'dataBlock',
        dataBlockType: 'multipleSelect',
        data: {
          prompt: 'Which of these do you get?',
          options: [
            { id: 'universalCredit', label: 'Universal Credit' },
            { id: 'childBenefit', label: 'Child Benefit' },
            { id: 'pensionCredit', label: 'Pension Credit' },
            { id: 'none', label: 'None of these', exclusive: true },
          ],
        },
        fallbackContent: [
          {
            type: 'textContent',
            format: 'markdown',
            text: 'Which of these do you get? Choose all that apply.\n\n- Universal Credit\n- Child Benefit\n- Pension Credit\n- None of these',
          },
        ],
      },
    ],
  }),
);

// TODO: A confirmation before the agent acts should be an interrupt, which
// pauses the agent until the end user answers and gives their answer as
// the result of the paused tool. Until interrupts are designed, it works
// like a select, and the agent gets the answer as text in the next
// message. Redo it once interrupts are designed.
export const ConfirmationDataBlock = named(
  'ConfirmationDataBlock',
  DataBlock.extend({
    dataBlockType: z.literal('confirmation'),
    data: z.strictObject({
      prompt: z.string().min(1),
      confirmLabel: z.string().min(1),
      declineLabel: z.string().min(1),
    }),
  }).meta({
    description: md`
      Asks the end user to confirm before the agent goes on, such as before
      it acts for them. The client sends their answer as a
      \`confirmation\` response input.
    `,
    examples: [
      {
        id: '5d1c8b36-9f4e-4a2b-b7d3-0e6a2c9f8b41',
        type: 'dataBlock',
        dataBlockType: 'confirmation',
        data: {
          prompt: 'Send a summary of this conversation to your email address?',
          confirmLabel: 'Send it',
          declineLabel: "Don't send it",
        },
        fallbackContent: [
          {
            type: 'textContent',
            format: 'markdown',
            text: 'Send a summary of this conversation to your email address?\n\nSay "Send it" or "Don\'t send it".',
          },
        ],
      },
    ],
  }),
);
