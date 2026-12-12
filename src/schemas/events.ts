// The events of a stream, and what they carry besides components.
import { z } from 'zod';
import { named, md, jsonText } from './registry.ts';
import { ApiError } from './errors.ts';
import {
  ComponentId,
  DisplayStructuredComponent,
  ExtendedStructuredComponent,
  InteractiveStructuredComponent,
  TextComponent,
  UnsupportedComponent,
} from './components.ts';
import { Fallback } from './text.ts';

export const InvokeStartedEvent = named(
  'InvokeStartedEvent',
  z
    .object({
      event: z.literal('invokeStarted'),
      data: jsonText(
        z.strictObject({
          messageId: z
            .uuid()
            .meta({ description: "The assistant message's id." }),
          receivedAt: z.iso.datetime().meta({
            description:
              'When the agent started the message, its `receivedAt`.',
          }),
        }),
      ),
    })
    .meta({
      description: md`
        The agent has been invoked with the end user's message and has started
        the assistant message. The user message is recorded with it if the
        invocation succeeds.
      `,
    }),
);

export const InvokeSucceededEvent = named(
  'InvokeSucceededEvent',
  z
    .object({
      event: z.literal('invokeSucceeded'),
      data: jsonText(
        z.strictObject({
          messageId: z.uuid(),
          feedbackUrl: z.string().meta({
            description: 'The relative path to give feedback on the message.',
          }),
          firstOutputAt: z.iso.datetime().meta({
            description:
              'When the first of the assistant message was sent, its `firstOutputAt`.',
          }),
          createdAt: z.iso.datetime().meta({
            description:
              "When the messages were stored, their `createdAt`. It's also the assistant message's `updatedAt`.",
          }),
        }),
      ),
    })
    .meta({
      description: md`
        The invocation succeeded, and the user message and assistant message are
        stored, with the times in \`data\`. From here the assistant message can be
        given feedback, at \`feedbackUrl\`.
      `,
    }),
);

export const InvokeFailedEvent = named(
  'InvokeFailedEvent',
  z
    .object({ event: z.literal('invokeFailed'), data: jsonText(ApiError) })
    .meta({
      description: md`
        The invocation failed. Components still open are not ended first, and
        nothing is stored: neither the user message nor the partial assistant
        message. The client can offer to send the message again.
      `,
    }),
);

export const TextComponentStartedEvent = named(
  'TextComponentStartedEvent',
  z
    .object({
      event: z.literal('textComponentStarted'),
      data: jsonText(
        z.strictObject({
          componentId: ComponentId,
          contentType: z.enum(['markdown']).meta({
            description: 'The type of the text content the deltas add to.',
          }),
        }),
      ),
    })
    .meta({
      description: md`
        A text component has started, after the components started before it.
        Its text arrives in \`textComponentDelta\` events.
      `,
    }),
);

export const TextComponentDeltaEvent = named(
  'TextComponentDeltaEvent',
  z
    .object({
      event: z.literal('textComponentDelta'),
      data: jsonText(
        z.strictObject({
          componentId: ComponentId,
          delta: z.string().min(1),
          contentType: z.enum(['markdown']).optional(),
        }),
      ),
    })
    .meta({
      description: md`
        The next piece of a text component's text, added to the end of its last
        text content. A \`contentType\` different from the last text content's
        type starts a new text content of that type.
      `,
    }),
);

export const TextComponentEndedEvent = named(
  'TextComponentEndedEvent',
  z
    .object({
      event: z.literal('textComponentEnded'),
      data: jsonText(z.strictObject({ componentId: ComponentId })),
    })
    .meta({
      description: md`
The text component is complete.
      `,
    }),
);

export const TextComponentEvent = named(
  'TextComponentEvent',
  z
    .object({
      event: z.literal('textComponent'),
      data: jsonText(z.strictObject({ component: TextComponent })),
    })
    .meta({
      description: md`
        A whole text component, sent at once rather than streamed, after the
        components started before it.
      `,
    }),
);

export const DisplayStructuredComponentStartedEvent = named(
  'DisplayStructuredComponentStartedEvent',
  z
    .object({
      event: z.literal('structuredComponentStarted'),
      data: jsonText(
        z.strictObject({
          componentId: ComponentId,
          component: z
            .enum(['sources', 'callout'])
            .meta({ description: 'The kind of structured component.' }),
          data: z.looseObject({}).optional(),
          fallback: Fallback.optional(),
        }),
      ),
    })
    .meta({
      description: md`
        A structured component has started, after the components started before
        it. \`data\` and \`fallback\` are where it starts, empty if left out. They
        are built up by \`structuredComponentDelta\` and
        \`structuredComponentSnapshot\` events until it ends.
      `,
    }),
);

export const JsonPatchOperation = named(
  'JsonPatchOperation',
  z.strictObject({
    op: z.enum(['add', 'remove', 'replace', 'move', 'copy', 'test']),
    path: z.string().meta({
      description: 'A JSON Pointer (RFC 6901) to the place to change.',
    }),
    from: z
      .string()
      .meta({ description: 'A JSON Pointer to the value to move or copy.' })
      .optional(),
    value: z.unknown().optional(),
  }),
);

export const JsonPatch = named(
  'JsonPatch',
  z
    .array(JsonPatchOperation)
    .min(1)
    .meta({ description: 'A JSON Patch (RFC 6902) document.' }),
);

export const StructuredComponentDeltaEvent = named(
  'StructuredComponentDeltaEvent',
  z
    .object({
      event: z.literal('structuredComponentDelta'),
      data: jsonText(
        z.strictObject({
          componentId: ComponentId,
          patch: JsonPatch.optional(),
          fallback: z.string().min(1).optional(),
        }),
      ),
    })
    .meta({
      description: md`
        A change to a structured component. \`patch\` is a JSON Patch (RFC 6902) to
        apply to its \`data\`. \`fallback\` is text to add to the end of its
        fallback's last text content.
      `,
    }),
);

export const StructuredComponentSnapshotEvent = named(
  'StructuredComponentSnapshotEvent',
  z
    .object({
      event: z.literal('structuredComponentSnapshot'),
      data: jsonText(
        z.strictObject({ componentId: ComponentId, data: z.looseObject({}) }),
      ),
    })
    .meta({
      description: md`
        The whole of a structured component's \`data\`, replacing what it had.
      `,
    }),
);

export const StructuredComponentEndedEvent = named(
  'StructuredComponentEndedEvent',
  z
    .object({
      event: z.literal('structuredComponentEnded'),
      data: jsonText(z.strictObject({ componentId: ComponentId })),
    })
    .meta({
      description: md`
The structured component is complete.
      `,
    }),
);

export const DisplayStructuredComponentEvent = named(
  'DisplayStructuredComponentEvent',
  z
    .object({
      event: z.literal('structuredComponent'),
      data: jsonText(z.strictObject({ component: DisplayStructuredComponent })),
    })
    .meta({
      description: md`
        A whole structured component, sent at once rather than streamed, after
        the components started before it.
      `,
    }),
);

export const UnsupportedComponentStartedEvent = named(
  'UnsupportedComponentStartedEvent',
  z
    .object({
      event: z.literal('unsupportedComponentStarted'),
      data: jsonText(
        z.strictObject({
          componentId: ComponentId,
          component: z.string().meta({
            description:
              "The kind of component, which the version doesn't have.",
          }),
          fallback: Fallback.optional(),
        }),
      ),
    })
    .meta({
      description: md`
        A component the API version doesn't have has started, after the
        components started before it. Only its fallback is streamed, as
        \`unsupportedComponentDelta\` events.
      `,
    }),
);

export const UnsupportedComponentDeltaEvent = named(
  'UnsupportedComponentDeltaEvent',
  z
    .object({
      event: z.literal('unsupportedComponentDelta'),
      data: jsonText(
        z.strictObject({
          componentId: ComponentId,
          fallback: z.string().min(1),
        }),
      ),
    })
    .meta({
      description: md`
        Text to add to the end of an unsupported component's fallback.
      `,
    }),
);

export const UnsupportedComponentEndedEvent = named(
  'UnsupportedComponentEndedEvent',
  z
    .object({
      event: z.literal('unsupportedComponentEnded'),
      data: jsonText(z.strictObject({ componentId: ComponentId })),
    })
    .meta({
      description: md`
The unsupported component is complete.
      `,
    }),
);

export const UnsupportedComponentEvent = named(
  'UnsupportedComponentEvent',
  z
    .object({
      event: z.literal('unsupportedComponent'),
      data: jsonText(z.strictObject({ component: UnsupportedComponent })),
    })
    .meta({
      description: md`
        A whole unsupported component, sent at once rather than streamed, after
        the components started before it.
      `,
    }),
);

export const StatusActivity = named(
  'StatusActivity',
  z
    .strictObject({
      activityId: z.uuid(),
      type: z.literal('status'),
      data: z.strictObject({ text: z.string().min(1) }).nullable(),
    })
    .meta({
      description:
        'What the agent is doing, in words, such as "Searching guidance".',
      examples: [
        {
          activityId: '2c8e4f1a-6b3d-4a97-8e25-1f0d9c7b3a64',
          type: 'status',
          data: { text: 'Searching guidance' },
        },
      ],
    }),
);

export const Activity = named(
  'Activity',
  z
    .discriminatedUnion('type', [StatusActivity])
    .meta({ description: 'Something the agent is doing, of a `type`.' }),
);

export const ActivitySnapshotEvent = named(
  'ActivitySnapshotEvent',
  z
    .object({ event: z.literal('activitySnapshot'), data: jsonText(Activity) })
    .meta({
      description: md`
        What the agent is doing, such as searching, for the client to show while
        it waits. The activity replaces any with the same \`activityId\`; one with
        \`data\` of \`null\` clears it. Activities aren't part of the assistant
        message.
      `,
    }),
);

export const ActivityDeltaEvent = named(
  'ActivityDeltaEvent',
  z
    .object({
      event: z.literal('activityDelta'),
      data: jsonText(
        z.strictObject({ activityId: z.uuid(), patch: JsonPatch }),
      ),
    })
    .meta({
      description: md`
        A change to an activity's \`data\`, as a JSON Patch (RFC 6902).
      `,
    }),
);

export const ConversationMetadata = named(
  'ConversationMetadata',
  z
    .strictObject({
      type: z.literal('conversation'),
      data: z.strictObject({
        conversationId: z.uuid(),
        createdAt: z.iso.datetime(),
      }),
    })
    .meta({
      description: 'The conversation was created. Only sent when starting one.',
    }),
);

export const Metadata = named(
  'Metadata',
  z
    .discriminatedUnion('type', [ConversationMetadata])
    .meta({ description: 'Information about a stream, of a `type`.' }),
);

export const MetadataEvent = named(
  'MetadataEvent',
  z.object({ event: z.literal('metadata'), data: jsonText(Metadata) }).meta({
    description: md`
      Information about the stream that isn't part of a message, of a \`type\`.
    `,
  }),
);

export const DisplayStreamEvent = named(
  'DisplayStreamEvent',
  z
    .union([
      InvokeStartedEvent,
      InvokeSucceededEvent,
      InvokeFailedEvent,
      TextComponentStartedEvent,
      TextComponentDeltaEvent,
      TextComponentEndedEvent,
      TextComponentEvent,
      DisplayStructuredComponentStartedEvent,
      StructuredComponentDeltaEvent,
      StructuredComponentSnapshotEvent,
      StructuredComponentEndedEvent,
      DisplayStructuredComponentEvent,
      UnsupportedComponentStartedEvent,
      UnsupportedComponentDeltaEvent,
      UnsupportedComponentEndedEvent,
      UnsupportedComponentEvent,
      ActivitySnapshotEvent,
      ActivityDeltaEvent,
      MetadataEvent,
    ])
    .meta({
      description: md`
        One Server-Sent Event of a stream. \`event\` names the kind of event
        and \`data\` holds a JSON document for it.

        A stream follows one invocation of the agent with the end user's
        message. It may open with \`metadata\` events, such as the new
        conversation when starting one. Then comes \`invokeStarted\`, the
        events that build the assistant message and show the agent's
        activity, and exactly one of \`invokeSucceeded\` or \`invokeFailed\`.

        The assistant message's components are built in the order they
        start. A component is either sent whole, in an event named after
        its type, or streamed: started, changed by deltas and snapshots,
        then ended. Several can be open at once, told apart by
        \`componentId\`.

        Clients should ignore events with an \`event\` they don't recognise,
        so new kinds can be added without breaking them.
      `,
      type: 'object',
      required: ['event', 'data'],
      properties: {
        event: { type: 'string' },
        data: { type: 'string', contentMediaType: 'application/json' },
      },
    }),
);

export const InteractiveStructuredComponentStartedEvent = named(
  'InteractiveStructuredComponentStartedEvent',
  z
    .object({
      event: z.literal('structuredComponentStarted'),
      data: jsonText(
        z.strictObject({
          componentId: ComponentId,
          component: z
            .enum([
              'sources',
              'callout',
              'singleSelect',
              'multipleSelect',
              'confirmation',
              'guardrailTriggered',
              'assumptions',
              'accordion',
              'guidingQuestion',
              'actions',
            ])
            .meta({ description: 'The kind of structured component.' }),
          data: z.looseObject({}).optional(),
          fallback: Fallback.optional(),
        }),
      ),
    })
    .meta({
      description: md`
        A structured component has started, after the components started before
        it. \`data\` and \`fallback\` are where it starts, empty if left out. They
        are built up by \`structuredComponentDelta\` and
        \`structuredComponentSnapshot\` events until it ends.
      `,
    }),
);

export const InteractiveStructuredComponentEvent = named(
  'InteractiveStructuredComponentEvent',
  z
    .object({
      event: z.literal('structuredComponent'),
      data: jsonText(
        z.strictObject({ component: InteractiveStructuredComponent }),
      ),
    })
    .meta({
      description: md`
        A whole structured component, sent at once rather than streamed, after
        the components started before it.
      `,
    }),
);

export const InteractiveStreamEvent = named(
  'InteractiveStreamEvent',
  z
    .union([
      InvokeStartedEvent,
      InvokeSucceededEvent,
      InvokeFailedEvent,
      TextComponentStartedEvent,
      TextComponentDeltaEvent,
      TextComponentEndedEvent,
      TextComponentEvent,
      InteractiveStructuredComponentStartedEvent,
      StructuredComponentDeltaEvent,
      StructuredComponentSnapshotEvent,
      StructuredComponentEndedEvent,
      InteractiveStructuredComponentEvent,
      UnsupportedComponentStartedEvent,
      UnsupportedComponentDeltaEvent,
      UnsupportedComponentEndedEvent,
      UnsupportedComponentEvent,
      ActivitySnapshotEvent,
      ActivityDeltaEvent,
      MetadataEvent,
    ])
    .meta({
      description: md`
        One Server-Sent Event of a stream. \`event\` names the kind of event
        and \`data\` holds a JSON document for it.

        A stream follows one invocation of the agent with the end user's
        message. It may open with \`metadata\` events, such as the new
        conversation when starting one. Then comes \`invokeStarted\`, the
        events that build the assistant message and show the agent's
        activity, and exactly one of \`invokeSucceeded\` or \`invokeFailed\`.

        The assistant message's components are built in the order they
        start. A component is either sent whole, in an event named after
        its type, or streamed: started, changed by deltas and snapshots,
        then ended. Several can be open at once, told apart by
        \`componentId\`.

        Clients should ignore events with an \`event\` they don't recognise,
        so new kinds can be added without breaking them.
      `,
      type: 'object',
      required: ['event', 'data'],
      properties: {
        event: { type: 'string' },
        data: { type: 'string', contentMediaType: 'application/json' },
      },
    }),
);

export const ExtendedStructuredComponentStartedEvent = named(
  'ExtendedStructuredComponentStartedEvent',
  z
    .object({
      event: z.literal('structuredComponentStarted'),
      data: jsonText(
        z.strictObject({
          componentId: ComponentId,
          component: z
            .enum([
              'sources',
              'callout',
              'singleSelect',
              'multipleSelect',
              'confirmation',
              'guardrailTriggered',
              'assumptions',
              'accordion',
              'guidingQuestion',
              'actions',
              'weather',
              'booking',
              'refund',
              'itinerary',
              'table',
              'barChart',
              'mortgageCalculator',
            ])
            .meta({ description: 'The kind of structured component.' }),
          data: z.looseObject({}).optional(),
          fallback: Fallback.optional(),
        }),
      ),
    })
    .meta({
      description: md`
        A structured component has started, after the components started before
        it. \`data\` and \`fallback\` are where it starts, empty if left out. They
        are built up by \`structuredComponentDelta\` and
        \`structuredComponentSnapshot\` events until it ends.
      `,
    }),
);

export const ExtendedStructuredComponentEvent = named(
  'ExtendedStructuredComponentEvent',
  z
    .object({
      event: z.literal('structuredComponent'),
      data: jsonText(
        z.strictObject({ component: ExtendedStructuredComponent }),
      ),
    })
    .meta({
      description: md`
        A whole structured component, sent at once rather than streamed, after
        the components started before it.
      `,
    }),
);

export const ExtendedStreamEvent = named(
  'ExtendedStreamEvent',
  z
    .union([
      InvokeStartedEvent,
      InvokeSucceededEvent,
      InvokeFailedEvent,
      TextComponentStartedEvent,
      TextComponentDeltaEvent,
      TextComponentEndedEvent,
      TextComponentEvent,
      ExtendedStructuredComponentStartedEvent,
      StructuredComponentDeltaEvent,
      StructuredComponentSnapshotEvent,
      StructuredComponentEndedEvent,
      ExtendedStructuredComponentEvent,
      UnsupportedComponentStartedEvent,
      UnsupportedComponentDeltaEvent,
      UnsupportedComponentEndedEvent,
      UnsupportedComponentEvent,
      ActivitySnapshotEvent,
      ActivityDeltaEvent,
      MetadataEvent,
    ])
    .meta({
      description: md`
        One Server-Sent Event of a stream. \`event\` names the kind of event
        and \`data\` holds a JSON document for it.

        A stream follows one invocation of the agent with the end user's
        message. It may open with \`metadata\` events, such as the new
        conversation when starting one. Then comes \`invokeStarted\`, the
        events that build the assistant message and show the agent's
        activity, and exactly one of \`invokeSucceeded\` or \`invokeFailed\`.

        The assistant message's components are built in the order they
        start. A component is either sent whole, in an event named after
        its type, or streamed: started, changed by deltas and snapshots,
        then ended. Several can be open at once, told apart by
        \`componentId\`.

        Clients should ignore events with an \`event\` they don't recognise,
        so new kinds can be added without breaking them.
      `,
      type: 'object',
      required: ['event', 'data'],
      properties: {
        event: { type: 'string' },
        data: { type: 'string', contentMediaType: 'application/json' },
      },
    }),
);
