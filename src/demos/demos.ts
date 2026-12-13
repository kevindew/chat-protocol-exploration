// A demo conversation for each kind of data block: what the client sends,
// and the stream that comes back. The messages the API stores are built
// from these (see conversation.ts), and demos.test.ts checks them all
// against the demo's version.
import {
  uuid,
  type DataBlock,
  type Demo,
  type StreamEvent,
} from './conversation.ts';

/** An invocation's stream: started, the events of its blocks, succeeded. */
const invocation = (
  seed: string,
  ...blocks: StreamEvent[][]
): StreamEvent[] => [
  {
    event: 'invokeStartedEvent',
    data: { type: 'invokeStartedEvent', invokeId: uuid(`${seed}:invoke`) },
  },
  ...blocks.flat(),
  { event: 'invokeSucceededEvent', data: { type: 'invokeSucceededEvent' } },
];

/** A text block streamed a few words at a time, as the agent writes it. */
const streamedText = (blockId: string, markdown: string): StreamEvent[] => [
  {
    event: 'textBlockStartedEvent',
    data: { type: 'textBlockStartedEvent', blockId, format: 'markdown' },
  },
  ...markdown.match(/(\S+\s*){1,4}/g)!.map((delta): StreamEvent => ({
    event: 'textBlockDeltaEvent',
    data: { type: 'textBlockDeltaEvent', blockId, delta },
  })),
  {
    event: 'textBlockEndedEvent',
    data: { type: 'textBlockEndedEvent', blockId },
  },
];

const wholeDataBlock = (block: DataBlock): StreamEvent[] => [
  { event: 'dataBlockEvent', data: { type: 'dataBlockEvent', block } },
];

const markdown = (text: string) => [
  { type: 'textContent' as const, text, format: 'markdown' as const },
];

const sourcesSummary = (() => {
  const id = (name: string) => uuid(`sourcesSummary:${name}`);
  return {
    slug: 'sources-summary',
    title: 'Sources summary',
    dataBlockType: 'sourcesSummary',
    version: '2026-12-01',
    summary:
      'The pages the assistant’s message is based on, for the end user to read more.',
    conversationId: id('conversation'),
    exchanges: [
      {
        heading: 'The end user asks a question',
        input: {
          type: 'textInput',
          content: 'How long can I get sick pay for?',
        },
        events: invocation(
          id('0'),
          streamedText(
            id('text'),
            'You can get Statutory Sick Pay (SSP) for up to **28 weeks** if you’re too ill to work.',
          ),
          wholeDataBlock({
            id: id('sources'),
            type: 'dataBlock',
            dataBlockType: 'sourcesSummary',
            data: {
              sources: [
                {
                  title: 'Statutory Sick Pay (SSP)',
                  url: 'https://www.example.org/statutory-sick-pay',
                },
                {
                  title: 'Taking sick leave',
                  url: 'https://www.example.org/taking-sick-leave',
                },
              ],
            },
            fallbackContent: markdown(
              'Sources:\n\n- [Statutory Sick Pay (SSP)](https://www.example.org/statutory-sick-pay)\n- [Taking sick leave](https://www.example.org/taking-sick-leave)',
            ),
          }),
        ),
      },
    ],
  } satisfies Demo;
})();

const outOfScopeWarning = (() => {
  const id = (name: string) => uuid(`outOfScopeWarning:${name}`);
  return {
    slug: 'out-of-scope-warning',
    title: 'Out of scope warning',
    dataBlockType: 'outOfScopeWarning',
    version: '2026-12-01',
    summary:
      'Warns that the end user’s question is outside what the assistant covers.',
    conversationId: id('conversation'),
    exchanges: [
      {
        heading: 'The end user asks about something else',
        input: { type: 'textInput', content: 'Will it rain tomorrow?' },
        events: invocation(
          id('0'),
          wholeDataBlock({
            id: id('warning'),
            type: 'dataBlock',
            dataBlockType: 'outOfScopeWarning',
            data: {
              content: markdown(
                'I can only help with questions about public services.',
              ),
            },
            fallbackContent: markdown(
              'I can only help with questions about public services.',
            ),
          }),
          streamedText(
            id('text'),
            'I can help with things like benefits, tax and driving.',
          ),
        ),
      },
    ],
  } satisfies Demo;
})();

const guardrailTriggered = (() => {
  const id = (name: string) => uuid(`guardrailTriggered:${name}`);
  return {
    slug: 'guardrail-triggered',
    title: 'Guardrail triggered',
    dataBlockType: 'guardrailTriggered',
    version: '2026-12-01',
    summary:
      'Shows that a guardrail stopped the assistant answering, such as when the end user shares personal details.',
    conversationId: id('conversation'),
    exchanges: [
      {
        heading: 'The end user shares personal details',
        input: {
          type: 'textInput',
          content:
            'My National Insurance number is QQ 12 34 56 C. Can you check my record?',
        },
        events: invocation(
          id('0'),
          wholeDataBlock({
            id: id('guardrail'),
            type: 'dataBlock',
            dataBlockType: 'guardrailTriggered',
            data: {
              content: markdown(
                'I can’t help with that. Don’t share personal details, such as your National Insurance number.',
              ),
            },
            fallbackContent: markdown(
              'I can’t help with that. Don’t share personal details, such as your National Insurance number.',
            ),
          }),
        ),
      },
    ],
  } satisfies Demo;
})();

const singleSelect = (() => {
  const id = (name: string) => uuid(`singleSelect:${name}`);
  const select = id('select');
  return {
    slug: 'single-select',
    title: 'Single select',
    dataBlockType: 'singleSelect',
    version: '2027-03-01',
    summary:
      'A question the end user answers by choosing one option. The client sends their choice as a response.',
    conversationId: id('conversation'),
    exchanges: [
      {
        heading: 'The end user asks a question',
        input: { type: 'textInput', content: 'Can I get sick pay?' },
        events: invocation(
          id('0'),
          streamedText(id('text0'), 'It depends on how you work.'),
          wholeDataBlock({
            id: select,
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
            fallbackContent: markdown(
              'Which of these describes you?\n\n- Employed\n- Self-employed: you run your own business\n- Not working',
            ),
          }),
        ),
      },
      {
        heading: 'The end user chooses an option',
        input: {
          type: 'responseInput',
          responseInputType: 'singleSelect',
          blockId: select,
          data: { optionId: 'employed' },
        },
        events: invocation(
          id('1'),
          streamedText(
            id('text1'),
            'As an employee, you can usually get Statutory Sick Pay (SSP) from your employer for up to 28 weeks.\n\nTell your employer you’re ill as soon as you can.',
          ),
        ),
      },
    ],
  } satisfies Demo;
})();

const multipleSelect = (() => {
  const id = (name: string) => uuid(`multipleSelect:${name}`);
  const select = id('select');
  return {
    slug: 'multiple-select',
    title: 'Multiple select',
    dataBlockType: 'multipleSelect',
    version: '2027-03-01',
    summary:
      'A question the end user answers by choosing one or more options. An exclusive option, such as “None of these”, clears the others.',
    conversationId: id('conversation'),
    exchanges: [
      {
        heading: 'The end user asks a question',
        input: {
          type: 'textInput',
          content: 'Can I get help with my heating bills?',
        },
        events: invocation(
          id('0'),
          streamedText(
            id('text0'),
            'Some help depends on the benefits you get.',
          ),
          wholeDataBlock({
            id: select,
            type: 'dataBlock',
            dataBlockType: 'multipleSelect',
            data: {
              prompt: 'Which of these do you get?',
              options: [
                { id: 'universalCredit', label: 'Universal Credit' },
                { id: 'pensionCredit', label: 'Pension Credit' },
                { id: 'childBenefit', label: 'Child Benefit' },
                { id: 'none', label: 'None of these', exclusive: true },
              ],
            },
            fallbackContent: markdown(
              'Which of these do you get? Choose all that apply.\n\n- Universal Credit\n- Pension Credit\n- Child Benefit\n- None of these',
            ),
          }),
        ),
      },
      {
        heading: 'The end user chooses options',
        input: {
          type: 'responseInput',
          responseInputType: 'multipleSelect',
          blockId: select,
          data: { optionIds: ['universalCredit', 'childBenefit'] },
        },
        events: invocation(
          id('1'),
          streamedText(
            id('text1'),
            'With Universal Credit, you might get a **Cold Weather Payment** when it’s very cold where you live. You don’t need to apply: it’s paid automatically.',
          ),
        ),
      },
    ],
  } satisfies Demo;
})();

const confirmation = (() => {
  const id = (name: string) => uuid(`confirmation:${name}`);
  const confirm = id('confirmation');
  return {
    slug: 'confirmation',
    title: 'Confirmation',
    dataBlockType: 'confirmation',
    version: '2027-03-01',
    summary:
      'Asks the end user to confirm before the agent does something for them. For now it works like a select. It’s expected to become an interrupt, where the agent pauses until the end user answers.',
    conversationId: id('conversation'),
    exchanges: [
      {
        heading: 'The end user asks the assistant to do something',
        input: {
          type: 'textInput',
          content: 'Can you email me a summary of this?',
        },
        events: invocation(
          id('0'),
          wholeDataBlock({
            id: confirm,
            type: 'dataBlock',
            dataBlockType: 'confirmation',
            data: {
              prompt:
                'Send a summary of this conversation to your email address?',
              confirmLabel: 'Send it',
              declineLabel: 'Don’t send it',
            },
            fallbackContent: markdown(
              'Send a summary of this conversation to your email address?\n\nSay “Send it” or “Don’t send it”.',
            ),
          }),
        ),
      },
      {
        heading: 'The end user confirms',
        input: {
          type: 'responseInput',
          responseInputType: 'confirmation',
          blockId: confirm,
          data: { confirmed: true },
        },
        events: invocation(
          id('1'),
          streamedText(
            id('text1'),
            'Done. I’ve sent the summary to your email address.',
          ),
        ),
      },
    ],
  } satisfies Demo;
})();

export const demos: Demo[] = [
  sourcesSummary,
  outOfScopeWarning,
  guardrailTriggered,
  singleSelect,
  multipleSelect,
  confirmation,
];
