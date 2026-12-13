// The events of a stream, and what they carry besides the assistant
// message.
import { z } from 'zod';
import { named, md, jsonText } from './registry.ts';
import { ApiError } from './errors.ts';
import { JsonPatch } from './json-patch.ts';
import {
  TextComponentStartedEvent,
  TextComponentDeltaEvent,
  TextComponentEndedEvent,
  TextComponentEvent,
  StructuredComponentStartedEvent,
  StructuredComponentDeltaEvent,
  StructuredComponentSnapshotEvent,
  StructuredComponentEndedEvent,
  StructuredComponentEvent,
  UnsupportedComponentStartedEvent,
  UnsupportedComponentDeltaEvent,
  UnsupportedComponentEndedEvent,
  UnsupportedComponentEvent,
} from './legacy/events.ts';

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
      description: md`
        The conversation was stored. Only sent when starting one, just
        before \`invokeSucceeded\`.
      `,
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

export const StreamEvent = named(
  'StreamEvent',
  z
    .union([
      InvokeStartedEvent,
      InvokeSucceededEvent,
      InvokeFailedEvent,
      TextComponentStartedEvent,
      TextComponentDeltaEvent,
      TextComponentEndedEvent,
      TextComponentEvent,
      StructuredComponentStartedEvent,
      StructuredComponentDeltaEvent,
      StructuredComponentSnapshotEvent,
      StructuredComponentEndedEvent,
      StructuredComponentEvent,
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
        message. It opens with \`invokeStarted\`, then the events that build
        the assistant message and show the agent's activity, and ends with
        exactly one of \`invokeSucceeded\` or \`invokeFailed\`. \`metadata\`
        events can come just before \`invokeSucceeded\`, such as the new
        conversation when starting one.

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
