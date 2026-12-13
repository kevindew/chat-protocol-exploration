// What assistant messages are made of.
import { z } from 'zod';
import { named, md } from './registry.ts';
import { Fallback, TextContent } from './text.ts';

export const ComponentId = named(
  'ComponentId',
  z.uuid().meta({
    description: 'Assigned by the server, and unique across conversations.',
  }),
);

export const TextComponent = named(
  'TextComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('textComponent'),
      content: z.array(TextContent).min(1),
    })
    .meta({
      description: 'A block of text.',
      examples: [
        {
          id: '1c8e4a2f-7b3d-4e9a-8f61-2d5c0b9e7a14',
          type: 'textComponent',
          content: [
            {
              type: 'textContent',
              content: 'It depends on how you work.',
              format: 'markdown',
            },
          ],
        },
      ],
    }),
);

export const Source = named(
  'Source',
  z.strictObject({ title: z.string(), url: z.url() }),
);

export const SourcesComponent = named(
  'SourcesComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('sources'),
      data: z.strictObject({ sources: z.array(Source).min(1) }),
      fallback: Fallback,
    })
    .meta({
      description:
        'The pages the message drew on, for the end user to read more.',
      examples: [
        {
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
              type: 'textContent',
              format: 'markdown',
              content:
                'Sources:\n\n- [Statutory Sick Pay (SSP)](https://www.example.org/statutory-sick-pay)\n- [Taking sick leave](https://www.example.org/taking-sick-leave)',
            },
          ],
        },
      ],
    }),
);

export const CalloutComponent = named(
  'CalloutComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('callout'),
      data: z.strictObject({
        variant: z.enum(['important', 'warning']),
        title: z.string().optional(),
        content: z.string().meta({ description: 'Plain text.' }),
      }),
      fallback: Fallback,
    })
    .meta({
      description: md`
        Information the end user mustn't miss, set apart from the message's
        text. A \`warning\` is for something that could cost them, such as a
        deadline that would lose them money.
      `,
      examples: [
        {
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
              type: 'textContent',
              format: 'markdown',
              content:
                '**Tell your employer within 7 days.** You might not get sick pay for the days before you tell them.',
            },
          ],
        },
      ],
    }),
);

export const DisplayStructuredComponent = named(
  'DisplayStructuredComponent',
  z.discriminatedUnion('component', [SourcesComponent, CalloutComponent]).meta({
    description: md`
      A structured component to read, in versions with components to read
      only: sources or a callout. Every structured component has a
      \`fallback\`, so any client can show it as text.
    `,
  }),
);

export const UnsupportedComponent = named(
  'UnsupportedComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('unsupportedComponent'),
      component: z.string().meta({
        description: 'The kind of structured component it stands in for.',
      }),
      fallback: Fallback,
    })
    .meta({
      description: md`
        A structured component the client's version doesn't have. Show its
        \`fallback\` instead.
      `,
      examples: [
        {
          id: '7f2b9d41-3a6c-4e8b-9d05-6c1e8a4f2b73',
          type: 'unsupportedComponent',
          component: 'singleSelect',
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                'Which of these describes you?\n\n- Employed\n- Self-employed\n- Not working',
            },
          ],
        },
      ],
    }),
);

export const DisplayComponent = named(
  'DisplayComponent',
  z
    .discriminatedUnion('type', [
      TextComponent,
      DisplayStructuredComponent,
      UnsupportedComponent,
    ])
    .meta({
      description: md`
        A part of an assistant message, in versions with components to read
        only: a block of text, or a structured component such as a list of
        sources. A structured component the version doesn't have is sent as an
        \`unsupportedComponent\`, with the same \`id\` and \`fallback\`.
      `,
    }),
);

export const Option = named(
  'Option',
  z.strictObject({
    id: z.string().meta({ description: 'Unique within the component.' }),
    label: z.string(),
    hint: z.string().optional(),
    exclusive: z
      .boolean()
      .meta({
        description:
          'In a multiple select, choosing this option clears the others, as with "None of these". A response can\'t choose it with other options.',
      })
      .optional(),
  }),
);

export const SingleSelectComponent = named(
  'SingleSelectComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('singleSelect'),
      data: z.strictObject({
        prompt: z.string(),
        options: z.array(Option).min(2),
      }),
      fallback: Fallback,
    })
    .meta({
      description: 'A question the end user answers by choosing one option.',
      examples: [
        {
          id: '7f2b9d41-3a6c-4e8b-9d05-6c1e8a4f2b73',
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
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                'Which of these describes you?\n\n- Employed\n- Self-employed\n- Not working',
            },
          ],
        },
      ],
    }),
);

export const MultipleSelectComponent = named(
  'MultipleSelectComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('multipleSelect'),
      data: z.strictObject({
        prompt: z.string(),
        options: z.array(Option).min(2),
      }),
      fallback: Fallback,
    })
    .meta({
      description:
        'A question the end user answers by choosing any of the options.',
      examples: [
        {
          id: '2a9f5c83-6e1b-4d07-8c4a-3b7e9d1f6a52',
          type: 'structuredComponent',
          component: 'multipleSelect',
          data: {
            prompt: 'Which of these apply to you?',
            options: [
              { id: 'children', label: 'I have children' },
              {
                id: 'health',
                label: 'I have a disability or health condition',
              },
              { id: 'carer', label: 'I care for someone' },
              { id: 'none', label: 'None of these', exclusive: true },
            ],
          },
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                'Which of these apply to you?\n\n- I have children\n- I have a disability or health condition\n- I care for someone\n- None of these',
            },
          ],
        },
      ],
    }),
);

export const ConfirmationComponent = named(
  'ConfirmationComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('confirmation'),
      data: z.strictObject({
        prompt: z.string(),
        confirmLabel: z.string(),
        declineLabel: z.string(),
      }),
      fallback: Fallback,
    })
    .meta({
      description: md`
        Asks the end user to confirm before the agent goes on, such as before
        it acts for them: the human in the loop.
      `,
      examples: [
        {
          id: '5d1c8b36-9f4e-4a2b-b7d3-0e6a2c9f8b41',
          type: 'structuredComponent',
          component: 'confirmation',
          data: {
            prompt:
              'Send a summary of this conversation to your email address?',
            confirmLabel: 'Send it',
            declineLabel: "Don't send it",
          },
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                'Send a summary of this conversation to your email address?\n\nSay "Send it" or "Don\'t send it".',
            },
          ],
        },
      ],
    }),
);

export const GuardrailTriggeredComponent = named(
  'GuardrailTriggeredComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('guardrailTriggered'),
      data: z.strictObject({
        guardrail: z.string().meta({
          description: md`
            Which guardrail it was, such as \`personalInformation\` or
            \`outOfScope\`. More can be added without a new version.
          `,
        }),
        title: z.string().optional(),
        content: z.string().meta({ description: 'Plain text.' }),
      }),
      fallback: Fallback,
    })
    .meta({
      description: md`
        Tells the end user that a guardrail stopped the agent answering as it
        usually would, and what they can do instead. Its text is written in
        advance, not generated. It can follow a short lead-in, or be the whole
        message, as when a question is outside what the agent covers.
      `,
      examples: [
        {
          id: '3d9b6e21-7c4a-4f85-9a12-6e0c8b5d3f47',
          type: 'structuredComponent',
          component: 'guardrailTriggered',
          data: {
            guardrail: 'personalInformation',
            title: 'Remove personal information',
            content:
              'Your message included a National Insurance number. Don’t share personal details such as your National Insurance number, bank details or address in this chat. Ask your question again without the number.',
          },
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                '**Remove personal information.** Your message included a National Insurance number. Don’t share personal details such as your National Insurance number, bank details or address in this chat. Ask your question again without the number.',
            },
          ],
        },
      ],
    }),
);

export const AssumptionsComponent = named(
  'AssumptionsComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('assumptions'),
      data: z.strictObject({
        prompt: z.string(),
        assumptions: z.array(z.string()).min(1),
      }),
      fallback: Fallback,
    })
    .meta({
      description: md`
        The things the agent assumed in its answer that would change it, for
        the end user to correct. Choosing one sends its text as an ordinary text
        message, so the component takes no response.
      `,
      examples: [
        {
          id: '6a1f4c87-2e9b-4d53-b8a0-4c7e1d9f2b36',
          type: 'structuredComponent',
          component: 'assumptions',
          data: {
            prompt: 'Is any of this true?',
            assumptions: [
              'My name or title has changed',
              'I’m 70 or over',
              'I drive a lorry or a bus',
            ],
          },
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                'Is any of this true?\n\n- My name or title has changed\n- I’m 70 or over\n- I drive a lorry or a bus',
            },
          ],
        },
      ],
    }),
);

export const AccordionComponent = named(
  'AccordionComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('accordion'),
      data: z.strictObject({
        sections: z
          .array(
            z.strictObject({
              heading: z.string(),
              content: z.string().meta({ description: 'Plain text.' }),
            }),
          )
          .min(1),
      }),
      fallback: Fallback,
    })
    .meta({
      description: md`
        Sections the end user opens when they want the detail, such as the
        ways to do something. Which sections are open is up to the client and
        isn’t recorded.
      `,
      examples: [
        {
          id: '8c2e5a19-4b7d-4f60-a3e1-9d6b0c4f7a28',
          type: 'structuredComponent',
          component: 'accordion',
          data: {
            sections: [
              {
                heading: 'Online',
                content:
                  'It costs £14 and your new licence should arrive within a week.',
              },
              {
                heading: 'By post',
                content:
                  'Send a D1 form with a new photo and a £17 cheque. It can take up to 3 weeks.',
              },
            ],
          },
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                '**Online**\n\nIt costs £14 and your new licence should arrive within a week.\n\n**By post**\n\nSend a D1 form with a new photo and a £17 cheque. It can take up to 3 weeks.',
            },
          ],
        },
      ],
    }),
);

export const GuidingQuestionComponent = named(
  'GuidingQuestionComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('guidingQuestion'),
      data: z.strictObject({
        prompt: z.string(),
        options: z
          .array(
            z.strictObject({
              label: z.string(),
              message: z.string().meta({
                description:
                  'The text sent for the end user when they choose the option.',
              }),
            }),
          )
          .min(1),
      }),
      fallback: Fallback,
    })
    .meta({
      description: md`
        A question at the end of an answer that suggests where to go next.
        Choosing an option sends its \`message\` as an ordinary text message, so
        the component takes no response. The end user can type something else
        instead, and once the conversation moves on the options no longer apply.
      `,
      examples: [
        {
          id: '1e7c3b95-6d2a-4f48-8b13-5a9e0d2c6f71',
          type: 'structuredComponent',
          component: 'guidingQuestion',
          data: {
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
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                'Would you like to know more about visa applications or entry requirements?',
            },
          ],
        },
      ],
    }),
);

export const Link = named(
  'Link',
  z.strictObject({ label: z.string(), url: z.url() }),
);

export const ActionsComponent = named(
  'ActionsComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('actions'),
      data: z.strictObject({
        primary: Link,
        secondary: z.array(Link).min(1).optional(),
      }),
      fallback: Fallback,
    })
    .meta({
      description: md`
        Links for the end user to act on, such as starting a service, with one
        main action.
      `,
      examples: [
        {
          id: '5f8a2d64-3c1e-4b97-a6d0-2e9b7c4f1a83',
          type: 'structuredComponent',
          component: 'actions',
          data: {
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
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                '[Start now](https://www.example.org/renew-driving-licence)\n\n[Watch the help video](https://www.example.org/renew-driving-licence/video)',
            },
          ],
        },
      ],
    }),
);

export const InteractiveStructuredComponent = named(
  'InteractiveStructuredComponent',
  z
    .discriminatedUnion('component', [
      SourcesComponent,
      CalloutComponent,
      SingleSelectComponent,
      MultipleSelectComponent,
      ConfirmationComponent,
      GuardrailTriggeredComponent,
      AssumptionsComponent,
      AccordionComponent,
      GuidingQuestionComponent,
      ActionsComponent,
    ])
    .meta({
      description: md`
        A structured component in versions with interactive components: one to
        read, or one the end user responds to or acts on, such as a question
        with options. Every structured component has a \`fallback\`, so any client
        can show it as text.
      `,
    }),
);

export const InteractiveComponent = named(
  'InteractiveComponent',
  z
    .discriminatedUnion('type', [
      TextComponent,
      InteractiveStructuredComponent,
      UnsupportedComponent,
    ])
    .meta({
      description: md`
        A part of an assistant message, in versions with interactive
        components: a block of text, or a structured component such as a list of
        sources or a question with options. A structured component the version
        doesn't have is sent as an \`unsupportedComponent\`, with the same \`id\` and
        \`fallback\`.
      `,
    }),
);

export const WeatherComponent = named(
  'WeatherComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('weather'),
      data: z.strictObject({
        location: z.string(),
        temperatureC: z.number(),
        conditions: z
          .string()
          .meta({ description: 'Such as `Sunny` or `Showers`.' }),
        windKph: z.number(),
        forecast: z.array(
          z.strictObject({
            date: z.iso.date(),
            highC: z.number(),
            lowC: z.number(),
            conditions: z.string(),
          }),
        ),
      }),
      fallback: Fallback,
    })
    .meta({
      description:
        'The weather now and the forecast for the next few days, for a place.',
      examples: [
        {
          id: '2b6d9f13-8e4c-4a71-b5f2-7c0a3e8d1b64',
          type: 'structuredComponent',
          component: 'weather',
          data: {
            location: 'Edinburgh',
            temperatureC: 7,
            conditions: 'Showers',
            windKph: 31,
            forecast: [
              { date: '2026-12-13', highC: 6, lowC: 1, conditions: 'Cloudy' },
              { date: '2026-12-14', highC: 9, lowC: 4, conditions: 'Sunny' },
            ],
          },
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                'Edinburgh: 7°C and showers, wind 31 km/h.\n\n- Sunday 13 December: cloudy, 1°C to 6°C\n- Monday 14 December: sunny, 4°C to 9°C',
            },
          ],
        },
      ],
    }),
);

export const BookingComponent = named(
  'BookingComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('booking'),
      data: z.strictObject({
        title: z.string(),
        start: z.iso.datetime(),
        end: z.iso.datetime().optional(),
        status: z.enum(['requested', 'confirmed']),
        reference: z.string().optional(),
      }),
      fallback: Fallback,
    })
    .meta({
      description: md`
        Something booked for the end user, or asked for on their behalf, such
        as an appointment or a table at a restaurant.
      `,
      examples: [
        {
          id: '9a3c7e51-2d8b-4f16-a4e9-0b5d2c7f8e63',
          type: 'structuredComponent',
          component: 'booking',
          data: {
            title: 'Call with Sam',
            start: '2026-12-15T10:00:00Z',
            end: '2026-12-15T10:30:00Z',
            status: 'confirmed',
          },
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                '**Call with Sam**, Tuesday 15 December, 10:00 to 10:30. Confirmed.',
            },
          ],
        },
      ],
    }),
);

export const RefundComponent = named(
  'RefundComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('refund'),
      data: z.strictObject({
        orderId: z.string(),
        item: z.string(),
        amount: z.number(),
        currency: z
          .string()
          .meta({ description: 'An ISO 4217 code, such as `GBP`.' }),
        status: z.enum(['proposed', 'issued', 'cancelled']),
      }),
      fallback: Fallback,
    })
    .meta({
      description: md`
        A refund of an order: one the agent proposes, one it has issued, or one
        the end user decided against.
      `,
      examples: [
        {
          id: '4e8b1d72-6a3f-4c95-b0d7-3f2a9e6c1b58',
          type: 'structuredComponent',
          component: 'refund',
          data: {
            orderId: '4821',
            item: 'Ceramic table lamp',
            amount: 64,
            currency: 'GBP',
            status: 'proposed',
          },
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                'Refund for order 4821, Ceramic table lamp: £64.00. Proposed.',
            },
          ],
        },
      ],
    }),
);

export const ItineraryComponent = named(
  'ItineraryComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('itinerary'),
      data: z.strictObject({
        title: z.string(),
        days: z.array(
          z.strictObject({
            title: z.string(),
            items: z.array(
              z.strictObject({
                time: z.string().regex(/^[0-2][0-9]:[0-5][0-9]$/),
                title: z.string(),
              }),
            ),
          }),
        ),
      }),
      fallback: Fallback,
    })
    .meta({
      description: 'A plan for a trip, day by day.',
      examples: [
        {
          id: '7d4a2f86-1b9e-4c37-8e50-6a3c0f9b2d14',
          type: 'structuredComponent',
          component: 'itinerary',
          data: {
            title: '3 days in Lisbon',
            days: [
              {
                title: 'Alfama and the castle',
                items: [
                  { time: '09:30', title: 'Tram 28 to Graça' },
                  { time: '10:30', title: 'Castelo de São Jorge' },
                ],
              },
            ],
          },
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                '**3 days in Lisbon**\n\nDay 1, Alfama and the castle:\n\n- 09:30 Tram 28 to Graça\n- 10:30 Castelo de São Jorge',
            },
          ],
        },
      ],
    }),
);

export const TableComponent = named(
  'TableComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('table'),
      data: z.strictObject({
        caption: z.string(),
        columns: z.array(z.string()).min(1),
        rows: z
          .array(z.array(z.string()))
          .meta({ description: 'Each row has a cell for each column.' }),
      }),
      fallback: Fallback,
    })
    .meta({
      description: 'Facts or figures to compare, as a table of text.',
      examples: [
        {
          id: '0c5e8a37-9f2d-4b64-a1c8-5e7b3d0f9a42',
          type: 'structuredComponent',
          component: 'table',
          data: {
            caption: 'Unit rates',
            columns: ['Tariff', 'Unit rate'],
            rows: [
              ['Fixed 12', '24.1p'],
              ['Tracker', 'Varies'],
            ],
          },
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content: 'Unit rates:\n\n- Fixed 12: 24.1p\n- Tracker: varies',
            },
          ],
        },
      ],
    }),
);

export const BarChartComponent = named(
  'BarChartComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('barChart'),
      data: z.strictObject({
        title: z
          .string()
          .meta({ description: 'Says what the values are, and their unit.' }),
        bars: z
          .array(z.strictObject({ label: z.string(), value: z.number() }))
          .min(1),
      }),
      fallback: Fallback,
    })
    .meta({
      description: 'Values to compare, as a bar chart.',
      examples: [
        {
          id: '6b9d3f28-4a7c-4e15-9d82-1c6e0a5b8f37',
          type: 'structuredComponent',
          component: 'barChart',
          data: {
            title: 'Monthly sales in 2026 (£ thousands)',
            bars: [
              { label: 'Jan', value: 42 },
              { label: 'Feb', value: 38 },
            ],
          },
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                'Monthly sales in 2026 (£ thousands):\n\n- Jan: 42\n- Feb: 38',
            },
          ],
        },
      ],
    }),
);

export const MortgageCalculatorComponent = named(
  'MortgageCalculatorComponent',
  z
    .strictObject({
      id: ComponentId,
      type: z.literal('structuredComponent'),
      component: z.literal('mortgageCalculator'),
      data: z.strictObject({
        price: z.number().meta({ description: 'The price of the home.' }),
        deposit: z.number(),
        ratePercent: z
          .number()
          .meta({ description: 'The yearly interest rate.' }),
        years: z.int().min(1),
        currency: z
          .string()
          .meta({ description: 'An ISO 4217 code, such as `GBP`.' }),
      }),
      fallback: Fallback,
    })
    .meta({
      description: md`
        A calculator for the monthly repayment on a mortgage, starting from the
        numbers in \`data\`. The end user changes the numbers and the client works
        out the repayment, without the agent. To ask the agent about the
        numbers, the client sends them in a text message.
      `,
      examples: [
        {
          id: '3f7a1c94-8d5e-4b26-a0f3-9b2e6d4c7a15',
          type: 'structuredComponent',
          component: 'mortgageCalculator',
          data: {
            price: 325000,
            deposit: 40000,
            ratePercent: 4.2,
            years: 25,
            currency: 'GBP',
          },
          fallback: [
            {
              type: 'textContent',
              format: 'markdown',
              content:
                'Borrowing £285,000 over 25 years at 4.2%, the repayment is about £1,536 a month.',
            },
          ],
        },
      ],
    }),
);

export const ExtendedStructuredComponent = named(
  'ExtendedStructuredComponent',
  z
    .discriminatedUnion('component', [
      SourcesComponent,
      CalloutComponent,
      SingleSelectComponent,
      MultipleSelectComponent,
      ConfirmationComponent,
      GuardrailTriggeredComponent,
      AssumptionsComponent,
      AccordionComponent,
      GuidingQuestionComponent,
      ActionsComponent,
      WeatherComponent,
      BookingComponent,
      RefundComponent,
      ItineraryComponent,
      TableComponent,
      BarChartComponent,
      MortgageCalculatorComponent,
    ])
    .meta({
      description: md`
        A structured component in versions with components for particular
        tasks, such as a weather forecast or a booking, as well as the
        interactive ones. Every structured component has a \`fallback\`, so any
        client can show it as text.
      `,
    }),
);

export const ExtendedComponent = named(
  'ExtendedComponent',
  z
    .discriminatedUnion('type', [
      TextComponent,
      ExtendedStructuredComponent,
      UnsupportedComponent,
    ])
    .meta({
      description: md`
        A part of an assistant message, in versions with components for
        particular tasks: a block of text, or a structured component such as a
        question with options or a weather forecast. A structured component the
        version doesn’t have is sent as an \`unsupportedComponent\`, with the same
        \`id\` and \`fallback\`.
      `,
    }),
);
