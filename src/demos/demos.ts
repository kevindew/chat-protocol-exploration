// The component demos: each of the AG-UI prototypes' scenarios, done with
// this API. Every demo is a scripted conversation, checked against the
// OpenAPI document by demos.test.ts.
import type {
  ApiVersion,
  Message,
  StreamEvent,
  StructuredComponent,
} from '../lib/api-types.ts';
import { COMPONENT_SINCE } from '../lib/versioned.ts';
import { monthlyRepayment } from '../site/mortgage.ts';
import {
  Script,
  status,
  streamedList,
  text,
  whole,
  type Turn,
} from './script.ts';

export type Demo = {
  slug: string;
  title: string;
  summary: string;
  /** How the AG-UI prototype did it, as Markdown. */
  prototype: string;
  /** How it's done with this API, as Markdown. */
  here: string;
  /** How it looks once the conversation moves on, as Markdown. */
  earlier?: string;
  /** Whether it touches on state, which isn't designed yet. */
  needsState?: boolean;
  group: 'conversation' | 'patterns';
  turns: Turn[];
  /** What the API stores once every turn is done. */
  messages: Message[];
  /** The kinds of structured component it uses. */
  components: StructuredComponent['component'][];
  /** The first version with every component it uses. */
  version: ApiVersion;
};

type DemoSpec = Omit<Demo, 'turns' | 'messages' | 'components' | 'version'> & {
  script: (script: Script) => void;
};

function structuredIn(events: StreamEvent[]) {
  return events.flatMap((e) =>
    e.event === 'structuredComponentStarted'
      ? [e.data.component as StructuredComponent['component']]
      : e.event === 'structuredComponent'
        ? [e.data.component.component]
        : [],
  );
}

function demo({ script: write, ...spec }: DemoSpec): Demo {
  const script = new Script(spec.slug);
  write(script);
  const components = [
    ...new Set(script.turns.flatMap((t) => structuredIn(t.events))),
  ];
  const version = components
    .map((c) => COMPONENT_SINCE[c])
    .reduce((a, b) => (b > a ? b : a), '2026-12-01' as ApiVersion);
  return {
    ...spec,
    turns: script.turns,
    messages: script.messages,
    components,
    version,
  };
}

const gbp = (amount: number) =>
  `£${Math.round(amount).toLocaleString('en-GB')}`;

const TAX_CODE_ANSWER =
  'You can find your tax code on your payslip or your P60, or in your personal tax account online.\n\n' +
  'Most people’s tax code is **1257L**. It means you can earn £12,570 a year before you pay Income Tax. If your code has changed, your employer will use the new one from your next payslip.';

const RENEWAL_WAYS = [
  {
    heading: 'Online',
    content:
      'It costs £14 and you pay by card. You need your current licence, your National Insurance number and your addresses for the last 3 years. Your new licence should arrive within a week.',
  },
  {
    heading: 'At a Post Office',
    content:
      'Take your current licence, a D1 form and a new photo to a Post Office that offers the photocard service. It costs £21.50, plus a fee for the photo. Your licence should arrive within 2 weeks.',
  },
  {
    heading: 'By post',
    content:
      'Send a D1 form, which you can get from a Post Office, with your current licence, a new photo and a £17 cheque or postal order. It can take up to 3 weeks.',
  },
];

const SALES = [42, 38, 51, 55, 61, 58, 64, 70, 66, 72, 81, 77].map(
  (value, i) => ({
    label: new Date(Date.UTC(2026, i, 1)).toLocaleString('en-GB', {
      month: 'short',
      timeZone: 'UTC',
    }),
    value,
  }),
);
const salesChart = (stopAfter?: number) =>
  streamedList(
    'barChart',
    { title: 'Monthly sales in 2026 (£ thousands)', bars: SALES },
    {
      list: 'bars',
      head: 'Monthly sales in 2026 (£ thousands):\n\n',
      line: (b: { label: string; value: number }) => `${b.label}: ${b.value}`,
      stopAfter,
    },
  );

const LISBON = [
  {
    title: 'Alfama and the castle',
    items: [
      { time: '09:30', title: 'Tram 28 to Graça' },
      { time: '10:30', title: 'Castelo de São Jorge' },
      { time: '13:00', title: 'Lunch in Alfama' },
      { time: '18:30', title: 'Sunset at Miradouro da Senhora do Monte' },
    ],
  },
  {
    title: 'Belém',
    items: [
      { time: '10:00', title: 'Jerónimos Monastery' },
      { time: '12:00', title: 'Pastéis de Belém' },
      { time: '14:00', title: 'Walk along the river to MAAT' },
    ],
  },
  {
    title: 'Sintra',
    items: [
      { time: '08:30', title: 'Train to Sintra' },
      { time: '10:00', title: 'Pena Palace' },
      { time: '13:30', title: 'Quinta da Regaleira' },
    ],
  },
];
type Day = (typeof LISBON)[number];
const itineraryFallback = (title: string, days: Day[]) =>
  [
    `**${title}**`,
    ...days.map(
      (day, i) =>
        `Day ${i + 1}, ${day.title}:\n\n${day.items.map((item) => `- ${item.time} ${item.title}`).join('\n')}`,
    ),
  ].join('\n\n');

const MORTGAGE = {
  price: 325000,
  deposit: 40000,
  ratePercent: 4.2,
  years: 25,
  currency: 'GBP',
};
const repayment = (years: number) =>
  monthlyRepayment(
    MORTGAGE.price - MORTGAGE.deposit,
    MORTGAGE.ratePercent,
    years,
  );
const mortgageFallback = (years: number) =>
  `Borrowing ${gbp(MORTGAGE.price - MORTGAGE.deposit)} over ${years} years at ${MORTGAGE.ratePercent}%, the repayment is about ${gbp(repayment(years))} a month.`;

export const demos: Demo[] = [
  demo({
    slug: 'streaming-text',
    title: 'Streaming text',
    summary:
      'The baseline: an assistant message that is one block of text, streamed a few words at a time.',
    prototype:
      '`RUN_STARTED`, then `TEXT_MESSAGE_START`, `TEXT_MESSAGE_CONTENT` and `TEXT_MESSAGE_END`, then `RUN_FINISHED`. For the follow-up, the client sent the whole conversation again.',
    here: '`invokeStarted`, then a text component that starts, grows by deltas and ends, then `invokeSucceeded`. The API holds the conversation, so for the follow-up the client sends only the new message.',
    group: 'conversation',
    script: (s) =>
      s
        .turn('How do I check my tax code?', [text(TAX_CODE_ANSWER)])
        .turn('Say that in one sentence', [
          text(
            'Your tax code is on your payslip, your P60 and your personal tax account, and for most people it’s **1257L**.',
          ),
        ]),
  }),
  demo({
    slug: 'guardrail',
    title: 'A guardrail notice',
    summary:
      'The end user shares something they shouldn’t. The agent writes a line of text, then a notice says what happened and what to do.',
    prototype:
      'The notice could arrive four ways: a `CUSTOM` event, an activity message, a tool call and its result, or metadata confirmed by a `MESSAGES_SNAPSHOT`. Each left a different trace in the history, and with three of them the agent couldn’t see on the next turn that the guardrail had fired.',
    here: 'One way: a `guardrailTriggered` component, sent whole because its text is written in advance. It’s part of the assistant message, so it’s in the conversation the agent reads and in what the client lists.\n\nThe user message is stored as it was sent, number and all. Whether the API should remove what a guardrail caught hasn’t been designed.',
    group: 'conversation',
    script: (s) =>
      s
        .turn(
          'My National Insurance number is QQ 12 34 56 C. What’s my tax code?',
          [
            text(
              'I can help you find your tax code, but I need to stop you there.',
            ),
            whole(
              'guardrailTriggered',
              {
                guardrail: 'personalInformation',
                title: 'Remove personal information',
                content:
                  'Your message included a National Insurance number. Don’t share personal details such as your National Insurance number, bank details or address in this chat. Ask your question again without the number.',
              },
              '**Remove personal information.** Your message included a National Insurance number. Don’t share personal details such as your National Insurance number, bank details or address in this chat. Ask your question again without the number.',
            ),
          ],
        )
        .turn('What’s my tax code?', [text(TAX_CODE_ANSWER)]),
  }),
  demo({
    slug: 'out-of-scope',
    title: 'A set response to an out-of-scope question',
    summary:
      'The end user asks something the agent doesn’t cover. Instead of an answer, it sends a response written in advance, shown so that it reads as a boundary rather than an answer.',
    prototype:
      'The mark that restyled the text could travel four ways: a `CUSTOM` event, metadata on `TEXT_MESSAGE_START`, metadata confirmed by a snapshot, or an activity message. assistant-ui dropped metadata from streamed events, so one of them didn’t work at all.',
    here: 'The same `guardrailTriggered` component as the guardrail notice, with `guardrail` set to `outOfScope` and no text before it. A set response is a guardrail that stops the agent answering, so it doesn’t need a component of its own.',
    group: 'conversation',
    script: (s) =>
      s
        .turn('Who will win the Premier League this year?', [
          whole(
            'guardrailTriggered',
            {
              guardrail: 'outOfScope',
              content:
                'I can only help with questions about Income Tax, so I can’t help with that question.',
            },
            'I can only help with questions about Income Tax, so I can’t help with that question.',
          ),
        ])
        .turn('How do I check my tax code?', [text(TAX_CODE_ANSWER)]),
  }),
  demo({
    slug: 'single-select',
    title: 'A question with one answer',
    summary:
      'Before it answers, the agent asks why the end user wants to know, with options to choose one from.',
    prototype:
      'A frontend tool, `choose_one`, that the app declared in `RunAgentInput.tools`. The question streamed in through the tool call’s arguments, and the run ended with the call pending. Continue sent the choice back as the tool’s result, in a new run.',
    here: 'A `singleSelect` component, its options streamed a patch at a time. Choosing one sends a message with a `response`, which starts the next invocation. The API records the response on the assistant message, and gives the user message the option’s label as its text, so any client can show it.',
    earlier:
      'The question shows the option chosen. The client reads that from the assistant message’s `responses`, so it’s the same after a reload.',
    group: 'conversation',
    script: (s) =>
      s
        .turn('Help me understand my tax code', [
          text('I can help with that. First, a quick question.'),
          streamedList(
            'singleSelect',
            {
              prompt: 'Why do you want to understand your tax code?',
              options: [
                { id: 'newJob', label: 'I’ve started a new job' },
                { id: 'overpaying', label: 'I think I pay too much tax' },
                { id: 'notSure', label: 'I’m not sure' },
              ],
            },
            {
              list: 'options',
              head: 'Why do you want to understand your tax code?\n\n',
              line: (o: { label: string }) => o.label,
            },
          ),
        ])
        .turn(
          {
            text: 'I’ve started a new job',
            response: {
              type: 'componentResponse',
              component: 'singleSelect',
              componentId: s.latest('singleSelect'),
              data: { optionId: 'newJob' },
            },
          },
          [
            text(
              'When you start a new job, your employer may use an **emergency tax code**, such as 1257L W1, until they have your details. It usually corrects itself within a few payslips, and any tax you overpaid comes back in your pay.',
            ),
          ],
        ),
  }),
  demo({
    slug: 'multi-select',
    title: 'A question with several answers',
    summary:
      'The agent asks which documents the end user has, with options to tick and a “None of these” that clears the others.',
    prototype:
      'A frontend tool, `choose_many`, like the single-select question. Its arguments named which option was exclusive, and the ticked options went back as the tool’s result.',
    here: 'A `multipleSelect` component. “None of these” is an option with `exclusive` set, so a client clears the others when it’s chosen, and the API rejects a response that chooses it with anything else. It’s sent as an option of its own, so the agent can tell “none apply” from no answer.',
    earlier:
      'The options chosen stay ticked. The client reads them from the assistant message’s `responses`.',
    group: 'conversation',
    script: (s) =>
      s
        .turn('How do I prove my right to work?', [
          text('That depends on the documents you have.'),
          streamedList(
            'multipleSelect',
            {
              prompt: 'Which of these do you have?',
              options: [
                { id: 'passport', label: 'A valid UK or Irish passport' },
                { id: 'eVisa', label: 'An eVisa' },
                { id: 'none', label: 'None of these', exclusive: true },
              ],
            },
            {
              list: 'options',
              head: 'Which of these do you have?\n\n',
              line: (o: { label: string }) => o.label,
            },
          ),
        ])
        .turn(
          {
            text: 'A valid UK or Irish passport, An eVisa',
            response: {
              type: 'componentResponse',
              component: 'multipleSelect',
              componentId: s.latest('multipleSelect'),
              data: { optionIds: ['passport', 'eVisa'] },
            },
          },
          [
            text(
              'Either will do. Show your employer your **passport** so they can check it and keep a copy, or get a **share code** for your eVisa online and give it to them with your date of birth.',
            ),
          ],
        ),
  }),
  demo({
    slug: 'assumptions',
    title: 'Assumptions the end user can correct',
    summary:
      'The agent answers, then lists what it assumed that would change the answer. The end user can choose one to correct it, or carry on.',
    prototype:
      'A backend tool, `list_assumptions`, that the agent closed straight away with a result, so the run could finish without waiting. A click sent an ordinary user message.',
    here: 'An `assumptions` component after the answer. Choosing one sends its text as an ordinary text message, as in the prototype, so a correction reads as something the end user said. It takes no response, because nothing about the component changes: the correction is the next message.',
    earlier:
      'The buttons switch off. The correction, if there is one, is the user message that follows.',
    group: 'conversation',
    script: (s) =>
      s
        .turn('I need to renew my driving licence', [
          text(
            'You can renew your photocard driving licence online. It costs **£14** and your new licence should arrive within a week.',
          ),
          streamedList(
            'assumptions',
            {
              prompt: 'Is any of this true?',
              assumptions: [
                'My name or title has changed',
                'I’m 70 or over',
                'I drive a lorry or a bus',
              ],
            },
            {
              list: 'assumptions',
              head: 'Is any of this true?\n\n',
              line: (a: string) => a,
            },
          ),
        ])
        .turn('I’m 70 or over', [
          text(
            'From 70 you renew **every 3 years**, and it’s **free**. You can still do it online. You’ll be asked to confirm that you meet the eyesight standard and have no medical conditions that affect your driving.',
          ),
        ]),
  }),
  demo({
    slug: 'accordion',
    title: 'Sections to open for the detail',
    summary:
      'Three ways to renew a driving licence, each a section the end user opens only if they want it.',
    prototype:
      'A backend tool, `show_guide`, with every section’s detail in its arguments. The arguments streamed, so the headings appeared one by one.',
    here: 'An `accordion` component whose sections stream a patch at a time. Opening and closing them is up to the client, and nothing goes back to the agent: the API doesn’t record which sections were opened.',
    earlier:
      'It stays as it was and keeps working. It’s something to refer back to, not a question.',
    group: 'conversation',
    script: (s) =>
      s.turn('What are the ways to renew my driving licence?', [
        text('There are three ways. Open the one that suits you.'),
        streamedList(
          'accordion',
          {
            sections: RENEWAL_WAYS,
          },
          {
            list: 'sections',
            head: '',
            line: (section: { heading: string; content: string }) =>
              `**${section.heading}**: ${section.content}`,
          },
        ),
      ]),
  }),
  demo({
    slug: 'guiding-question',
    title: 'A guiding question',
    summary:
      'At the end of its answer, the agent suggests where to go next: a question with a couple of options.',
    prototype:
      'A backend tool, `suggest_next`, closed with a result so nothing waited. Picking an option sent its prompt as a user message.',
    here: 'A `guidingQuestion` component. Each option has a `label` for the button and the `message` to send, so the button can say less than the message does. Choosing one sends the message as ordinary text, and the component takes no response.',
    earlier:
      'The options go, because the offer has expired, and the question stays as grey text. The user message that follows shows what was chosen.',
    group: 'conversation',
    script: (s) =>
      s
        .turn('I’m planning to visit the UK', [
          text(
            'Whether you need a visa depends on your nationality, why you’re coming and how long you’re staying. Many visitors can stay for up to **6 months** without a visa, but most now need an **Electronic Travel Authorisation (ETA)** before they travel.',
          ),
          whole(
            'guidingQuestion',
            {
              prompt:
                'Would you like to know more about visa applications or entry requirements?',
              options: [
                {
                  label: 'Visa applications',
                  message: 'Tell me about visa applications',
                },
                {
                  label: 'Entry requirements',
                  message: 'Tell me about entry requirements',
                },
              ],
            },
            'Would you like to know more about visa applications or entry requirements?',
          ),
        ])
        .turn('Tell me about visa applications', [
          text(
            'You apply online for a **Standard Visitor visa** before you travel. It costs **£127** for up to 6 months, and you’ll usually get a decision within 3 weeks. You’ll need to go to a visa application centre to give your fingerprints and a photo.',
          ),
        ]),
  }),
  demo({
    slug: 'actions',
    title: 'A main action and others',
    summary:
      'When the end user is ready to act, the agent offers a start button and a secondary action.',
    prototype:
      'A backend tool, `offer_actions`, with a start link, a secondary link and an item for the end user’s plan. “Add to my plan” wrote to AG-UI shared state, which went to the agent with every run.',
    here: 'An `actions` component with a `primary` link and `secondary` ones. Following a link leaves the chat and tells the agent nothing. The plan is left out, because state hasn’t been designed.',
    earlier: 'Nothing changes: the links still work.',
    needsState: true,
    group: 'conversation',
    script: (s) =>
      s.turn('I’m ready to renew my driving licence online', [
        text(
          'You’ll need your current licence, your National Insurance number and your addresses for the last 3 years. It costs £14.',
        ),
        whole(
          'actions',
          {
            primary: {
              label: 'Start now',
              url: 'https://www.example.org/renew-driving-licence',
            },
            secondary: [
              {
                label: 'Watch the help video',
                url: 'https://www.example.org/renew-driving-licence/video',
              },
            ],
          },
          '[Start now](https://www.example.org/renew-driving-licence)\n\n[Watch the help video](https://www.example.org/renew-driving-licence/video)',
        ),
      ]),
  }),
  demo({
    slug: 'weather',
    title: 'A forecast that fills in',
    summary:
      'The agent looks up the weather. A forecast starts with the place, and fills in when the agent has the forecast.',
    prototype:
      'A backend tool, `get_weather`. The app had a component registered for the tool’s name, so the call drew a weather card from its streaming arguments and filled it in from the result. A tool with no component registered got a default view.',
    here: 'A `weather` component. It starts with only the place while a status says what the agent is doing, then a `structuredComponentSnapshot` gives it the whole forecast at once. How the agent got the forecast stays behind the API. There’s no default view: a component the client’s version doesn’t have arrives as an unsupported component, with its fallback text.',
    group: 'patterns',
    script: (s) =>
      s.turn('What’s the weather in Edinburgh?', [
        text('I’ll check the forecast for Edinburgh.'),
        (id) => {
          const componentId = id();
          const activityId = id();
          return [
            {
              event: 'structuredComponentStarted',
              data: {
                componentId,
                component: 'weather',
                data: { location: 'Edinburgh' },
              },
            },
            {
              event: 'activitySnapshot',
              data: {
                activityId,
                type: 'status',
                data: { text: 'Getting the forecast' },
              },
            },
            {
              event: 'structuredComponentSnapshot',
              data: {
                componentId,
                data: {
                  location: 'Edinburgh',
                  temperatureC: 7,
                  conditions: 'Showers',
                  windKph: 31,
                  forecast: [
                    {
                      date: '2026-12-13',
                      highC: 6,
                      lowC: 1,
                      conditions: 'Cloudy',
                    },
                    {
                      date: '2026-12-14',
                      highC: 9,
                      lowC: 4,
                      conditions: 'Sunny',
                    },
                    {
                      date: '2026-12-15',
                      highC: 7,
                      lowC: 2,
                      conditions: 'Rain',
                    },
                  ],
                },
              },
            },
            {
              event: 'structuredComponentDelta',
              data: {
                componentId,
                fallback:
                  'Edinburgh: 7°C and showers, wind 31 km/h.\n\n- Sunday: cloudy, 1°C to 6°C\n- Monday: sunny, 4°C to 9°C\n- Tuesday: rain, 2°C to 7°C',
              },
            },
            {
              event: 'activitySnapshot',
              data: { activityId, type: 'status', data: null },
            },
            { event: 'structuredComponentEnded', data: { componentId } },
          ];
        },
        text('Bring a waterproof: showers today, then a dry and sunny Monday.'),
      ]),
  }),
  demo({
    slug: 'time-slot',
    title: 'Choosing a time',
    summary:
      'The agent finds free times for a call, the end user picks one, and the agent books it.',
    prototype:
      'A frontend tool, `choose_time_slot`, that only the app could carry out. The run ended with the call pending, and the app showed a picker and sent the choice back as a tool message. A backend tool then created the calendar event.',
    here: 'There are no frontend tools. The agent asks with a `singleSelect` whose options are the times, and the response starts the next invocation. The event it books is a `booking` component.',
    group: 'patterns',
    script: (s) =>
      s
        .turn('Book a 30-minute call with Sam next week', [
          text('I found three times when you and Sam are both free.'),
          whole(
            'singleSelect',
            {
              prompt: 'Which time works for you?',
              options: [
                {
                  id: '2026-12-15T10:00:00Z',
                  label: 'Tuesday 15 December, 10:00',
                },
                {
                  id: '2026-12-16T09:30:00Z',
                  label: 'Wednesday 16 December, 09:30',
                },
                {
                  id: '2026-12-17T14:00:00Z',
                  label: 'Thursday 17 December, 14:00',
                },
              ],
            },
            'Which time works for you?\n\n- Tuesday 15 December, 10:00\n- Wednesday 16 December, 09:30\n- Thursday 17 December, 14:00',
          ),
        ])
        .turn(
          {
            text: 'Tuesday 15 December, 10:00',
            response: {
              type: 'componentResponse',
              component: 'singleSelect',
              componentId: s.latest('singleSelect'),
              data: { optionId: '2026-12-15T10:00:00Z' },
            },
          },
          [
            whole(
              'booking',
              {
                title: 'Call with Sam',
                start: '2026-12-15T10:00:00Z',
                end: '2026-12-15T10:30:00Z',
                status: 'confirmed',
              },
              '**Call with Sam**, Tuesday 15 December, 10:00 to 10:30. Confirmed.',
            ),
            text('Done. Sam has been sent an invitation.'),
          ],
        ),
  }),
  demo({
    slug: 'refund',
    title: 'Confirming before the agent acts',
    summary:
      'The agent proposes a refund and asks the end user to confirm it before it issues it.',
    prototype:
      'The agent ended the run with an `interrupt` outcome holding a JSON Schema, and the app built an approval form from it, with an amount and a note. Submitting the form started a new run with `RunAgentInput.resume`.',
    here: 'An invocation can’t pause. The agent proposes the refund with a `refund` component and asks with a `confirmation`, and the response starts the next invocation, which shows the refund as issued. The prototype’s amount and note are left out: the end user confirms the refund the agent proposes, or doesn’t.',
    earlier:
      'The confirmation shows the answer, from the assistant message’s `responses`. The proposed refund stays as it was, and the next message has the refund as issued.',
    group: 'patterns',
    script: (s) =>
      s
        .turn('My lamp arrived broken. Can I get a refund for order 4821?', [
          text('Sorry about that. Order 4821 qualifies for a full refund.'),
          whole(
            'refund',
            {
              orderId: '4821',
              item: 'Ceramic table lamp',
              amount: 64,
              currency: 'GBP',
              status: 'proposed',
            },
            'Refund for order 4821, Ceramic table lamp: £64. Proposed.',
          ),
          whole(
            'confirmation',
            {
              prompt: 'Refund £64 to the card you paid with?',
              confirmLabel: 'Refund it',
              declineLabel: 'Don’t refund it',
            },
            'Refund £64 to the card you paid with?\n\nSay “Refund it” or “Don’t refund it”.',
          ),
        ])
        .turn(
          {
            text: 'Refund it',
            response: {
              type: 'componentResponse',
              component: 'confirmation',
              componentId: s.latest('confirmation'),
              data: { confirmed: true },
            },
          },
          [
            whole(
              'refund',
              {
                orderId: '4821',
                item: 'Ceramic table lamp',
                amount: 64,
                currency: 'GBP',
                status: 'issued',
              },
              'Refund for order 4821, Ceramic table lamp: £64. Issued.',
            ),
            text('Done. It should reach your account within 5 working days.'),
          ],
        ),
  }),
  demo({
    slug: 'itinerary',
    title: 'A plan built up over the conversation',
    summary:
      'The agent drafts a 3-day itinerary, a day and an item at a time, and changes it when asked.',
    prototype:
      'The itinerary was AG-UI shared state, built with `STATE_SNAPSHOT` and JSON Patch `STATE_DELTA` events. The end user could remove items, and their version went back to the agent in `RunAgentInput.state`.',
    here: 'An `itinerary` component, built by JSON Patch deltas to its data, each with the fallback text for what it adds. A change the end user asks for comes as a new itinerary in the next message, so the first stays as it was. Editing the itinerary in place isn’t covered, because that needs state.',
    earlier:
      'The first itinerary stays as it was. The latest message has the current plan.',
    needsState: true,
    group: 'patterns',
    script: (s) =>
      s
        .turn('Plan 3 days in Lisbon', [
          (id) => {
            const componentId = id();
            const title = '3 days in Lisbon';
            return [
              {
                event: 'structuredComponentStarted',
                data: {
                  componentId,
                  component: 'itinerary',
                  data: { title, days: [] },
                  fallback: [{ type: 'markdown', text: `**${title}**` }],
                },
              },
              ...LISBON.flatMap((day, d): StreamEvent[] => [
                {
                  event: 'structuredComponentDelta',
                  data: {
                    componentId,
                    patch: [
                      {
                        op: 'add',
                        path: '/days/-',
                        value: { title: day.title, items: [] },
                      },
                    ],
                    fallback: `\n\nDay ${d + 1}, ${day.title}:\n`,
                  },
                },
                ...day.items.map((item): StreamEvent => ({
                  event: 'structuredComponentDelta',
                  data: {
                    componentId,
                    patch: [
                      { op: 'add', path: `/days/${d}/items/-`, value: item },
                    ],
                    fallback: `\n- ${item.time} ${item.title}`,
                  },
                })),
              ]),
              { event: 'structuredComponentEnded', data: { componentId } },
            ];
          },
          text('Here’s a first draft. Tell me what to change.'),
        ])
        .turn('Add a rainy-day option to day 2', [
          (id) => {
            const days = structuredClone(LISBON);
            days[1]!.items.push({
              time: '15:30',
              title: 'If it rains: National Tile Museum',
            });
            return whole(
              'itinerary',
              { title: '3 days in Lisbon', days },
              itineraryFallback('3 days in Lisbon', days),
            )(id);
          },
          text(
            'I’ve added the National Tile Museum to day 2, in case it rains.',
          ),
        ]),
  }),
  demo({
    slug: 'activity',
    title: 'Progress while the agent works',
    summary:
      'While the agent researches heat pump grants, the client shows what it’s doing. Then the answer streams, with its sources.',
    prototype:
      'Two activity messages, a research plan the agent ticked off and a list of search results, patched by `ACTIVITY_DELTA` events as it worked. The citations came in a `CUSTOM` event.',
    here: 'A `status` activity whose text changes as the agent works, cleared before the answer streams. Activities aren’t stored, so once the message is complete only its text and the `sources` it drew on are left. A checklist like the prototype’s would be a new kind of activity.',
    group: 'patterns',
    script: (s) =>
      s.turn('What grants are there for heat pumps?', [
        status(
          'Searching for grant schemes',
          'Checking the schemes in Scotland and Wales',
          'Reading 3 pages',
        ),
        text(
          'In England and Wales the **Boiler Upgrade Scheme** gives £7,500 off an air or ground source heat pump. Scotland has its own scheme, with a grant of up to £7,500 and an optional interest-free loan. In Wales, lower-income households may get a heat pump paid for in full through the **Nest** scheme.',
        ),
        streamedList(
          'sources',
          {
            sources: [
              {
                title: 'Boiler Upgrade Scheme',
                url: 'https://www.example.org/boiler-upgrade-scheme',
              },
              {
                title: 'Home Energy Scotland grant and loan',
                url: 'https://www.example.org/home-energy-scotland',
              },
              {
                title: 'Nest scheme',
                url: 'https://www.example.org/nest-scheme',
              },
            ],
          },
          {
            list: 'sources',
            head: 'Sources:\n\n',
            line: (source: { title: string; url: string }) =>
              `[${source.title}](${source.url})`,
          },
        ),
      ]),
  }),
  demo({
    slug: 'booking-form',
    title: 'Booking a table',
    summary:
      'The end user asks for a table at a restaurant. The agent asks what time, then requests the booking.',
    prototype:
      'The agent sent a whole booking form as A2UI operations inside an activity, built from a catalogue of generic parts: text, a text field, choice pickers and a button. Pressing the button sent the form back in `RunAgentInput.forwardedProps`.',
    here: 'The API has no declarative UI: the agent uses the components the API defines. The time is a `singleSelect`, the response starts the next invocation, and the request is a `booking` with status `requested`. The party size comes from the end user’s message, and the API has no text field other than the message itself.',
    group: 'patterns',
    script: (s) =>
      s
        .turn('Book a table for 2 at Lume on Friday', [
          text('Lume has three tables for 2 left on Friday.'),
          whole(
            'singleSelect',
            {
              prompt: 'What time would you like?',
              options: [
                { id: '18:30', label: '18:30' },
                { id: '19:45', label: '19:45' },
                { id: '21:00', label: '21:00' },
              ],
            },
            'What time would you like?\n\n- 18:30\n- 19:45\n- 21:00',
          ),
        ])
        .turn(
          {
            text: '19:45',
            response: {
              type: 'componentResponse',
              component: 'singleSelect',
              componentId: s.latest('singleSelect'),
              data: { optionId: '19:45' },
            },
          },
          [
            whole(
              'booking',
              {
                title: 'Table for 2 at Lume',
                start: '2026-12-18T19:45:00Z',
                status: 'requested',
                reference: 'LUME-5521',
              },
              '**Table for 2 at Lume**, Friday 18 December, 19:45. Requested, reference LUME-5521.',
            ),
            text('I’ve asked for it. Lume will text you to confirm.'),
          ],
        ),
  }),
  demo({
    slug: 'comparison',
    title: 'Comparing options',
    summary:
      'The agent compares three energy tariffs with a chart and a table, and says which suits the end user.',
    prototype:
      'A `present` tool whose arguments were a tree of generic parts: a card holding facts, a chart, a table and a badge. The app drew each partial tree as the arguments streamed in.',
    here: 'Components with a meaning of their own, rather than a tree of parts: a `barChart` and a `table`, each with its own fallback, and a `callout` for the advice. The agent can’t lay parts out as it likes, but every client knows what each component is, and an app on an earlier version still gets the facts as text.',
    group: 'patterns',
    script: (s) =>
      s.turn('Compare three energy tariffs for my home', [
        text('Here’s what each would cost for a year, using 3,100 kWh.'),
        streamedList(
          'barChart',
          {
            title: 'Cost for a year (£)',
            bars: [
              { label: 'Fixed 12', value: 1588 },
              { label: 'Tracker', value: 1462 },
              { label: 'Heat pump', value: 1391 },
            ],
          },
          {
            list: 'bars',
            head: 'Cost for a year (£):\n\n',
            line: (b: { label: string; value: number }) =>
              `${b.label}: £${b.value.toLocaleString('en-GB')}`,
          },
        ),
        whole(
          'table',
          {
            caption: 'What each costs',
            columns: ['Tariff', 'Unit rate', 'Standing charge', 'Exit fee'],
            rows: [
              ['Fixed 12', '24.1p', '48p a day', '£50'],
              ['Tracker', 'Changes daily', '47p a day', 'None'],
              ['Heat pump', '8p to 31p', '52p a day', 'None'],
            ],
          },
          'What each costs:\n\n- Fixed 12: 24.1p a unit, 48p a day, £50 to leave\n- Tracker: changes daily, 47p a day, nothing to leave\n- Heat pump: 8p to 31p a unit, 52p a day, nothing to leave',
        ),
        whole(
          'callout',
          {
            variant: 'important',
            title: 'Heat pump is cheapest',
            content:
              'It’s cheapest if you can use most of your electricity overnight.',
          },
          '**Heat pump is cheapest.** It’s cheapest if you can use most of your electricity overnight.',
        ),
      ]),
  }),
  demo({
    slug: 'mortgage-calculator',
    title: 'A calculator to try numbers in',
    summary:
      'The agent opens a mortgage calculator with some starting numbers. The end user tries their own, and asks about a longer term.',
    prototype:
      'An MCP App: the agent pointed at a self-contained HTML widget, which the app loaded into a sandboxed iframe. The widget could call a tool of its own and post a message into the chat.',
    here: `A \`mortgageCalculator\` component, which the app builds itself. It starts from the agent’s numbers, and the end user changes them and sees the repayment without the agent being involved. To ask about the numbers, the app sends them in a text message. No code crosses the API.`,
    group: 'patterns',
    script: (s) =>
      s
        .turn('Help me work out my mortgage repayments', [
          text(
            'Here’s a calculator to try your own numbers in. It starts from a £325,000 home with a £40,000 deposit.',
          ),
          whole('mortgageCalculator', MORTGAGE, mortgageFallback(25)),
        ])
        .turn('What about a 30-year term?', [
          text(
            `Over 30 years you’d pay ${gbp(repayment(25) - repayment(30))} less a month, but about ${gbp(repayment(30) * 360 - repayment(25) * 300)} more interest overall.`,
          ),
          whole(
            'mortgageCalculator',
            { ...MORTGAGE, years: 30 },
            mortgageFallback(30),
          ),
        ]),
  }),
  demo({
    slug: 'failure',
    title: 'A failure part way through',
    summary:
      'A chart is streaming when the invocation fails. The end user sends the message again, and this time it completes.',
    prototype:
      'A chart drawn from streaming tool arguments, cut off by `RUN_ERROR`. The bars that had arrived stayed on screen, marked incomplete. Retrying started a new run, with the failed message in the history the client sent back.',
    here: 'The `barChart` streams a bar at a time, and the invocation fails after 7 bars. Open components aren’t ended and nothing is stored, so the client keeps what it showed, marked as failed, and sends the same message again. The second invocation starts from a conversation with no trace of the first.',
    group: 'patterns',
    script: (s) =>
      s
        .turn(
          'Chart our monthly sales for this year',
          [text('Here are this year’s sales.'), salesChart(7)],
          { fail: 'The agent could not finish the message' },
        )
        .turn('Chart our monthly sales for this year', [
          text('Here are this year’s sales.'),
          salesChart(),
          text(
            'Sales grew through the year, and November was the best month, at **£81,000**.',
          ),
        ]),
  }),
];

export const demoBySlug = (slug: string) => demos.find((d) => d.slug === slug);
