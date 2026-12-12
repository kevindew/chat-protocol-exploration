// Generates the document's message and stream examples from scripted
// events, so a stream and the messages built from it always agree.
//
//   pnpm generate:examples   writes them into openapi/chat-api.yaml
//   pnpm check:generated     fails if the document's copy is out of date
//
// They go between the marker comments in `components.examples`. Examples
// outside the markers are written by hand.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as prettier from 'prettier';
import { stringify } from 'yaml';
import type {
  AssistantMessage,
  ComponentResponse,
  Component,
  StreamEvent,
  StructuredComponent,
  TextComponent,
} from '../src/lib/api-types.ts';
import { formatServerSentEvent } from '../src/lib/event-stream.ts';
import { storedAssistantMessage } from '../src/lib/exchange.ts';
import {
  presentEvents,
  presentMessage,
  published,
  type StoredMessage,
} from '../src/lib/versioned.ts';

const CONVERSATION = '3f1c9a7e-2b4d-4e8a-9c61-5d7f0b2a8e14';

/** A time a number of milliseconds after another. */
const later = (at: string, ms: number) =>
  new Date(Date.parse(at) + ms).toISOString();
// How long after the agent starts a message it sends the first of it, and
// the messages are stored.
const FIRST_OUTPUT_MS = 640;
const STORED_MS = 3210;
const feedbackUrl = (id: string) =>
  `/conversations/${CONVERSATION}/messages/${id}/feedback`;

type Part =
  | { text: string[]; id: string }
  | { whole: Component }
  | {
      streamed: StructuredComponent;
      list: string;
      head: string;
      line: (item: never) => string;
    }
  | { events: StreamEvent[] };

const ACTIVITY = '2c8e4f1a-6b3d-4a97-8e25-1f0d9c7b3a64';
const activity = (text: string | null): StreamEvent => ({
  event: 'activitySnapshot',
  data: {
    activityId: ACTIVITY,
    type: 'status',
    data: text === null ? null : { text },
  },
});

type UserSpec = {
  id: string;
  textId: string;
  text: string;
  at: string;
  response?: ComponentResponse;
};

function exchange(opts: {
  created?: string;
  assistant: { id: string; at: string };
  parts: Part[];
  error?: string;
}): StreamEvent[] {
  const { assistant } = opts;
  const events: StreamEvent[] = [];
  if (opts.created) {
    events.push({
      event: 'metadata',
      data: {
        type: 'conversation',
        data: { conversationId: CONVERSATION, createdAt: opts.created },
      },
    });
  }
  events.push({
    event: 'invokeStarted',
    data: { messageId: assistant.id, receivedAt: assistant.at },
  });
  for (const part of opts.parts) {
    if ('text' in part) {
      events.push({
        event: 'textComponentStarted',
        data: { componentId: part.id, contentType: 'markdown' },
      });
      for (const delta of part.text) {
        events.push({
          event: 'textComponentDelta',
          data: { componentId: part.id, delta },
        });
      }
      if (!opts.error)
        events.push({
          event: 'textComponentEnded',
          data: { componentId: part.id },
        });
    } else if ('whole' in part) {
      events.push({
        event: part.whole.type,
        data: { component: part.whole },
      } as StreamEvent);
    } else if ('streamed' in part) {
      const { id, component, data } = part.streamed;
      const items = (data as Record<string, unknown[]>)[part.list]!;
      events.push({
        event: 'structuredComponentStarted',
        data: {
          componentId: id,
          component,
          data: { ...data, [part.list]: [] },
          fallback: [{ type: 'markdown', text: part.head }],
        },
      });
      items.forEach((item, index) => {
        events.push({
          event: 'structuredComponentDelta',
          data: {
            componentId: id,
            patch: [{ op: 'add', path: `/${part.list}/-`, value: item }],
            fallback: `${index > 0 ? '\n' : ''}- ${part.line(item as never)}`,
          },
        });
      });
      events.push({
        event: 'structuredComponentEnded',
        data: { componentId: id },
      });
    } else {
      events.push(...part.events);
    }
  }
  events.push(
    opts.error
      ? { event: 'invokeFailed', data: { error: opts.error } }
      : {
          event: 'invokeSucceeded',
          data: {
            messageId: assistant.id,
            feedbackUrl: feedbackUrl(assistant.id),
            firstOutputAt: later(assistant.at, FIRST_OUTPUT_MS),
            createdAt: later(assistant.at, STORED_MS),
          },
        },
  );
  return events;
}

const serialize = (events: StreamEvent[]) =>
  events
    .map((e) =>
      formatServerSentEvent({ event: e.event, data: JSON.stringify(e.data) }),
    )
    .join('');

/** The user message as the API stores it: a response keeps its words. */
function userMessage(user: UserSpec, createdAt: string): StoredMessage {
  const fields = {
    id: user.id,
    type: 'message',
    messageType: 'user',
    receivedAt: user.at,
    createdAt,
  } as const;
  const asText: TextComponent = {
    id: user.textId,
    type: 'textComponent',
    content: [{ type: 'plain', text: user.text }],
  };
  return user.response
    ? { ...fields, response: user.response, inWords: asText }
    : { ...fields, components: [asText] };
}

function messagesOf(
  user: UserSpec,
  events: StreamEvent[],
): [StoredMessage, AssistantMessage] {
  const assistant = storedAssistantMessage(events);
  return [userMessage(user, assistant.createdAt), assistant];
}

const page = (messages: unknown[]) => ({
  messages,
  earlierMessagesUrl: null,
  laterMessagesUrl: null,
});

// The first exchange: text, then its sources.
const sources = {
  id: '4b7d2e90-1c5a-4f38-a6e2-8d3f0c7b5a19',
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
  fallback: [
    {
      type: 'markdown',
      text: 'Sources:\n\n- [Statutory Sick Pay (SSP)](https://www.example.org/statutory-sick-pay)\n- [Taking sick leave](https://www.example.org/taking-sick-leave)',
    },
  ],
} as const;

const firstUser: UserSpec = {
  id: '8a2e4f10-6c3b-4d9e-a7f2-1b5c9e0d3a67',
  textId: 'b3f6a1d4-2c8e-4a5b-9f73-1e0d6c4b8a27',
  text: 'Tell me about Statutory Sick Pay',
  at: '2026-12-12T10:15:02.114Z',
};
type Source = { title: string; url: string };
const first = exchange({
  created: '2026-12-12T10:15:02.114Z',
  assistant: {
    id: 'c47d2b91-0e5a-4f38-b6c2-9a1e7d4f8b03',
    at: '2026-12-12T10:15:03.902Z',
  },
  parts: [
    {
      events: [
        activity('Searching guidance'),
        {
          event: 'activityDelta',
          data: {
            activityId: ACTIVITY,
            patch: [{ op: 'replace', path: '/text', value: 'Reading 2 pages' }],
          },
        },
        activity(null),
      ],
    },
    {
      id: 'e6a2c9f4-5b1d-4f87-a3e0-9c7b2d5f1a68',
      text: [
        'You could get Statutory Sick Pay (SSP) ',
        "if you're employed and too ill to work. It's paid by your employer for up to 28 weeks.\n\n",
        "You'll get £118.75 a week, from the first day you're off sick.",
      ],
    },
    {
      streamed: structuredClone(sources) as unknown as StructuredComponent,
      list: 'sources',
      head: 'Sources:\n\n',
      line: (s: Source) => `[${s.title}](${s.url})`,
    },
  ],
});

// A follow-up: text, then a callout sent whole.
const followUpUser: UserSpec = {
  id: 'e19b7c42-5d8a-4b3f-9e60-7c2d1a4f8e95',
  textId: 'f2d8a6b1-9c3e-4b75-8a14-6e0f3c7d9b52',
  text: 'How do I claim it?',
  at: '2026-12-12T10:17:21.006Z',
};
const followUpAssistant = {
  id: '0b8f3e6d-7a21-4c59-8d4e-6f1a2b9c5d70',
  at: '2026-12-12T10:17:22.340Z',
};
const followUpTextId = 'a7c3e1f9-4d2b-4e68-b9a5-1f8d6c2e0b34';
const followUp = exchange({
  assistant: followUpAssistant,
  parts: [
    {
      id: followUpTextId,
      text: [
        "Tell your employer you're sick ",
        "by their deadline, or within 7 days if they don't have one.",
      ],
    },
    {
      whole: {
        id: '9e3a6c15-8d2f-4b74-b1e9-5f0a7c3d2e86',
        type: 'structuredComponent',
        component: 'callout',
        data: {
          variant: 'important',
          title: 'Tell your employer within 7 days',
          content:
            'You might not get sick pay for the days before you tell them.',
        },
        fallback: [
          {
            type: 'markdown',
            text: '**Tell your employer within 7 days.** You might not get sick pay for the days before you tell them.',
          },
        ],
      },
    },
  ],
});
const failed = exchange({
  assistant: followUpAssistant,
  parts: [{ id: followUpTextId, text: ["Tell your employer you're sick "] }],
  error: 'The agent could not finish the message',
});

// A question, streamed an option at a time, and the response to it.
const QUESTION_ID = '7f2b9d41-3a6c-4e8b-9d05-6c1e8a4f2b73';
const questionUser: UserSpec = {
  id: '2d7a9c14-8b3e-4f61-a5d2-9e0c7b4f1a38',
  textId: 'c1e9b5a3-7f2d-4c86-a0b4-3d6e8f1a2c97',
  text: 'Can I get Statutory Sick Pay?',
  at: '2026-12-12T11:02:10.020Z',
};
const question = exchange({
  assistant: {
    id: '6e4b1f83-2c9d-4a7e-b0f5-3d8a6c2e9b17',
    at: '2026-12-12T11:02:11.480Z',
  },
  parts: [
    {
      id: 'd4b8f2a6-1e3c-4a97-b5d0-7c2e9a4f6b13',
      text: ['It depends on how you work.'],
    },
    {
      streamed: {
        id: QUESTION_ID,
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
        fallback: [],
      },
      list: 'options',
      head: 'Which of these describes you?\n\n',
      line: (o: { label: string }) => o.label,
    },
  ],
});
const response: ComponentResponse = {
  type: 'componentResponse',
  component: 'singleSelect',
  componentId: QUESTION_ID,
  data: { optionId: 'employed' },
};
const responseUser: UserSpec = {
  id: '9c3e5a27-1f8b-4d64-8e2a-7b0d4c6f3e91',
  textId: 'e8a4c2f6-3b9d-4e15-a7c1-5f0b8d3e6a29',
  text: 'Employed',
  at: '2026-12-12T11:02:19.733Z',
  response,
};
// The answer to a response is scripted, so it is sent whole.
const answer = exchange({
  assistant: {
    id: 'a5f2d8c6-3e1b-4b97-9c40-8d2e6f1a7b53',
    at: '2026-12-12T11:02:20.905Z',
  },
  parts: [
    {
      whole: {
        id: 'b9d5f3a7-2c6e-4b81-9e40-8a1c4f7d2e56',
        type: 'textComponent',
        content: [
          {
            type: 'markdown',
            text: "As an employee, you could get Statutory Sick Pay from your employer if you're too ill to work.",
          },
        ],
      },
    },
  ],
});

const firstMessages = messagesOf(firstUser, first);
const [questionUserMessage, questionAssistant] = messagesOf(
  questionUser,
  question,
);
const answerMessages = messagesOf(responseUser, answer);
const questionMessages: StoredMessage[] = [
  questionUserMessage,
  {
    ...questionAssistant,
    updatedAt: answerMessages[1].createdAt,
    responses: [
      {
        ...response,
        userMessageId: responseUser.id,
        createdAt: responseUser.at,
      },
    ],
  },
  ...answerMessages,
];
const FEEDBACK_AT = '2026-12-12T10:16:40.531Z';

const examples = {
  MessagesPage: {
    summary: "A conversation's first exchange",
    dataValue: page(firstMessages),
  },
  MessagesPageWithFeedback: {
    summary: 'After the user gave feedback',
    dataValue: page([
      firstMessages[0],
      {
        ...firstMessages[1],
        updatedAt: FEEDBACK_AT,
        feedback: { reaction: 'positive', createdAt: FEEDBACK_AT },
        feedbackUrl: null,
      },
    ]),
  },
  MessagesPageWithFollowUp: {
    summary: 'A follow-up',
    dataValue: page([...firstMessages, ...messagesOf(followUpUser, followUp)]),
  },
  MessagesPageWithQuestion: {
    summary: 'A question, answered with a tap',
    description:
      'The same messages as a client on `2027-03-01` or later sees them. The question is a structured component, and the response to it is recorded in the assistant message’s `responses`.',
    dataValue: page(questionMessages.map(published)),
  },
  MessagesPageWithUnsupportedQuestion: {
    summary: 'A question, answered in words',
    description:
      'The same messages as a `2026-12-01` client sees them. That version has no questions, so the question is an unsupported component with its fallback, and the response is only its text.',
    dataValue: page(
      questionMessages.map((m) => presentMessage(m, '2026-12-01')),
    ),
  },
  NewConversationStream: {
    summary: 'Starting a conversation with a message',
    description:
      'Metadata names the new conversation. The agent shows what it is doing, then streams its text and, a source at a time, the sources it drew on.',
    serializedValue: serialize(first),
  },
  FollowUpStream: {
    summary: 'A follow-up',
    description: 'Streamed text, then a callout sent whole.',
    serializedValue: serialize(followUp),
  },
  QuestionStream: {
    summary: 'A question',
    description:
      'Asking which option applies, as a client on `2027-03-01` or later is sent it. The options stream a patch at a time, with the fallback text for each.',
    serializedValue: serialize(question),
  },
  UnsupportedQuestionStream: {
    summary: 'A question, unsupported',
    description:
      'The same stream as a `2026-12-01` client is sent it. That version has no questions, so the question streams as an unsupported component: only its fallback, the question as text. The end user answers in words.',
    serializedValue: serialize(presentEvents(question, '2026-12-01')),
  },
  ResponseStream: {
    summary: 'After a response to a component',
    description: 'The text is sent whole, as a `textComponent` event.',
    serializedValue: serialize(answer),
  },
  FailedStream: {
    summary: 'An invocation that fails part way',
    description:
      'The open text component is never ended, and nothing is stored.',
    serializedValue: serialize(failed),
  },
  // Last, as a comment after a stream's |+ block would read as part of it.
  ResponseInput: {
    summary: 'A response to a component',
    dataValue: { response },
  },
};

const START =
  '    # Generated by scripts/generate-examples.ts. Run pnpm generate:examples.\n';
const END = '    # End of generated examples.\n';
const specPath = resolve(import.meta.dirname, '../openapi/chat-api.yaml');

const generated = stringify(examples, {
  lineWidth: 0,
  blockQuote: 'literal',
  aliasDuplicateObjects: false,
})
  .replace(/^/gm, '    ')
  .replace(/ +$/gm, '');

const current = readFileSync(specPath, 'utf8');
const start = current.indexOf(START);
const end = current.indexOf(END);
if (start === -1 || end < start) {
  throw new Error(`No generated examples markers in ${specPath}`);
}
const updated = await prettier.format(
  current.slice(0, start + START.length) + generated + current.slice(end),
  { ...(await prettier.resolveConfig(specPath)), filepath: specPath },
);

if (process.argv.includes('--check')) {
  if (updated !== current) {
    console.error(
      'The generated examples in the document are out of date. Run pnpm generate:examples.',
    );
    process.exit(1);
  }
  console.log('The generated examples are up to date.');
} else {
  writeFileSync(specPath, updated);
}
