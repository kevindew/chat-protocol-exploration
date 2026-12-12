// The mock's agent: scripted replies, chosen by matching the end user's
// message. There's no model behind it, so every run is the same.
import type {
  ComponentResponse,
  InteractiveComponent,
  StructuredComponent,
  TextContent,
} from '../lib/api-types.ts';

type Spec<T> = T extends StructuredComponent
  ? Omit<T, 'id' | 'fallback'>
  : never;
/** A structured component as the agent writes it: no id or fallback yet. */
export type ComponentSpec = Spec<StructuredComponent>;

export type Reply = {
  text: string;
  components?: ComponentSpec[];
  /** Fail the reply after streaming this much of its text. */
  failAfter?: number;
};

export type Turn = {
  content: string;
  /** The component the end user responded to, and how. */
  responding?: { component: InteractiveComponent; response: ComponentResponse };
};

const list = (items: string[]) => items.map((item) => `- ${item}`).join('\n');

/** The component as Markdown, for clients that can't show it. */
export function fallbackFor(spec: ComponentSpec): TextContent[] {
  const text = (() => {
    switch (spec.component) {
      case 'sources':
        return `Sources:\n\n${list(spec.data.sources.map((s) => `[${s.title}](${s.url})`))}`;
      case 'callout':
        return spec.data.title
          ? `**${spec.data.title}.** ${spec.data.content}`
          : spec.data.content;
      case 'singleSelect':
      case 'multipleSelect':
        return `${spec.data.prompt}\n\n${list(spec.data.options.map((o) => o.label))}`;
      case 'confirmation':
        return `${spec.data.prompt}\n\nReply "${spec.data.confirmLabel}" or "${spec.data.declineLabel}".`;
    }
  })();
  return [{ type: 'markdown', text }];
}

/** The component, ready to send: with a new id and its fallback. */
export const buildComponent = (spec: ComponentSpec, id: string) =>
  ({
    ...structuredClone(spec),
    id,
    fallback: fallbackFor(spec),
  }) as StructuredComponent;

const employmentStatus: ComponentSpec = {
  type: 'structuredComponent',
  component: 'singleSelect',
  data: {
    prompt: 'Which of these describes you?',
    options: [
      { id: 'employed', label: 'Employed' },
      { id: 'selfEmployed', label: 'Self-employed' },
      { id: 'notWorking', label: 'Not working' },
    ],
  },
};

const situations: ComponentSpec = {
  type: 'structuredComponent',
  component: 'multipleSelect',
  data: {
    prompt: 'Which of these apply to you?',
    options: [
      { id: 'children', label: 'I have children' },
      { id: 'health', label: 'I have a disability or health condition' },
      { id: 'carer', label: 'I care for someone' },
      { id: 'none', label: 'None of these', exclusive: true },
    ],
  },
};

const sources: ComponentSpec = {
  type: 'structuredComponent',
  component: 'sources',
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
};

const tellEmployer: ComponentSpec = {
  type: 'structuredComponent',
  component: 'callout',
  data: {
    variant: 'important',
    title: 'Tell your employer within 7 days',
    content: 'You might not get sick pay for the days before you tell them.',
  },
};

const sendSummary: ComponentSpec = {
  type: 'structuredComponent',
  component: 'confirmation',
  data: {
    prompt: 'Send a summary of this conversation to your email address?',
    confirmLabel: 'Send it',
    declineLabel: "Don't send it",
  },
};

const SICK_PAY =
  "You could get Statutory Sick Pay (SSP) if you're employed and too ill to work. It's paid by your employer for up to 28 weeks.\n\nYou'll get £118.75 a week, from the first day you're off sick.";

const EMPLOYMENT_REPLIES: Record<string, string> = {
  employed:
    "As an employee, you could get Statutory Sick Pay from your employer if you're too ill to work.",
  selfEmployed:
    "You can't get Statutory Sick Pay if you're self-employed, but you may be able to get Employment and Support Allowance.",
  notWorking:
    "You can't get Statutory Sick Pay if you're not working. You may be able to get Universal Credit or Employment and Support Allowance.",
};

const SITUATION_REPLIES: Record<string, string> = {
  children: '- Child Benefit, if you have children under 16',
  health: '- Personal Independence Payment, for extra costs of a condition',
  carer: "- Carer's Allowance, if you care for someone 35 hours a week",
};

/** Messages the mock has a reply for, to suggest to people trying it. */
export const SUGGESTED_PROMPTS = [
  'Tell me about Statutory Sick Pay',
  'Can I get Statutory Sick Pay?',
  'How do I claim sick pay?',
  'What help can I get?',
  'Email me a summary',
  'Show me a failed reply',
];

const HELP_MESSAGE = `This is a mock of the Chat API, so it only knows a few replies. Try one of these:\n\n${SUGGESTED_PROMPTS.map((p) => `- ${p}`).join('\n')}`;

function replyToResponse(response: ComponentResponse): Reply {
  switch (response.component) {
    case 'singleSelect':
      return {
        text: EMPLOYMENT_REPLIES[response.data.optionId] ?? HELP_MESSAGE,
      };
    case 'multipleSelect': {
      const help = response.data.optionIds
        .map((id) => SITUATION_REPLIES[id])
        .filter(Boolean);
      return {
        text:
          help.length > 0
            ? `You might be able to get:\n\n${help.join('\n')}`
            : "Based on that, there's no extra help I can point you to.",
      };
    }
    case 'confirmation':
      return {
        text: response.data.confirmed
          ? 'Done. The real service would send the summary now.'
          : "OK, I won't send anything.",
      };
  }
}

const SCRIPT: [RegExp, Reply][] = [
  [
    /fail|error/i,
    {
      text: "Tell your employer you're sick by their deadline.",
      failAfter: 31,
    },
  ],
  [
    /((can|could) i (get|claim)|eligib).*(sick pay|\bssp\b)/i,
    { text: 'It depends on how you work.', components: [employmentStatus] },
  ],
  [
    /claim|apply/i,
    {
      text: "Tell your employer you're sick by their deadline, or within 7 days if they don't have one.",
      components: [tellEmployer],
    },
  ],
  [/sick pay|\bssp\b/i, { text: SICK_PAY, components: [sources] }],
  [
    /help|support|benefit/i,
    {
      text: "There's help for different situations.",
      components: [situations],
    },
  ],
  [
    /email|summary|send/i,
    {
      text: 'I can email you a summary of this conversation.',
      components: [sendSummary],
    },
  ],
];

export function reply(turn: Turn): Reply {
  if (turn.responding) return replyToResponse(turn.responding.response);
  return (
    SCRIPT.find(([pattern]) => pattern.test(turn.content))?.[1] ?? {
      text: HELP_MESSAGE,
    }
  );
}
