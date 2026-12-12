// The mock's agent: scripted replies, chosen by matching the end user's
// message. There's no model behind it, so every run is the same.
import type {
  Component,
  ComponentResponse,
  MultipleSelectComponent,
} from '../lib/api-types.ts';

export type Reply = {
  text: string;
  components?: Component[];
  /** Fail the reply after streaming this much of its text. */
  failAfter?: number;
};

export type Turn = {
  content: string;
  /** The component the end user responded to, and how. */
  responding?: { component: Component; response: ComponentResponse };
};

const employmentStatus: Component = {
  id: 'employment-status',
  type: 'single_select',
  prompt: 'Which of these describes you?',
  options: [
    { id: 'employed', label: 'Employed' },
    { id: 'self-employed', label: 'Self-employed' },
    { id: 'not-working', label: 'Not working' },
  ],
  response: null,
};

const situations: MultipleSelectComponent = {
  id: 'situations',
  type: 'multiple_select',
  prompt: 'Which of these apply to you?',
  options: [
    { id: 'children', label: 'I have children' },
    { id: 'health', label: 'I have a disability or health condition' },
    { id: 'carer', label: 'I care for someone' },
    { id: 'none', label: 'None of these', exclusive: true },
  ],
  response: null,
};

const sendSummary: Component = {
  id: 'send-summary',
  type: 'confirmation',
  prompt: 'Send a summary of this conversation to your email address?',
  confirmLabel: 'Send it',
  declineLabel: "Don't send it",
  response: null,
};

const SICK_PAY =
  "You could get Statutory Sick Pay (SSP) if you're employed and too ill to work. It's paid by your employer for up to 28 weeks.\n\nYou'll get £118.75 a week, from the first day you're off sick.";

const EMPLOYMENT_REPLIES: Record<string, string> = {
  employed:
    "As an employee, you could get Statutory Sick Pay from your employer if you're too ill to work.",
  'self-employed':
    "You can't get Statutory Sick Pay if you're self-employed, but you may be able to get Employment and Support Allowance.",
  'not-working':
    "You can't get Statutory Sick Pay if you're not working. You may be able to get Universal Credit or Employment and Support Allowance.",
};

const SITUATION_REPLIES: Record<string, string> = {
  children: '- Child Benefit, if you have children under 16',
  health: '- Personal Independence Payment, for extra costs of a condition',
  carer: "- Carer's Allowance, if you care for someone 35 hours a week",
};

const HELP_MESSAGE =
  'This is a mock of the Chat API, so it only knows a few replies. Try one of these:\n\n- Can I get Statutory Sick Pay?\n- How do I claim sick pay?\n- What help can I get?\n- Email me a summary\n- Show me a failed reply';

function replyToResponse(response: ComponentResponse): Reply {
  switch (response.type) {
    case 'single_select':
      return { text: EMPLOYMENT_REPLIES[response.optionId] ?? HELP_MESSAGE };
    case 'multiple_select': {
      const help = response.optionIds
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
        text: response.confirmed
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
    },
  ],
  [/sick pay|\bssp\b/i, { text: SICK_PAY }],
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
