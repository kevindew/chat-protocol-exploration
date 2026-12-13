// The events that stream components, not yet migrated to blocks (see
// NOTES.md).
import { z } from 'zod';
import { named, md, jsonText } from '../registry.ts';
import { JsonPatch } from '../json-patch.ts';
import {
  ComponentId,
  Fallback,
  StructuredComponent,
  TextComponent,
  UnsupportedComponent,
} from './components.ts';

export const TextComponentStartedEvent = named(
  'TextComponentStartedEvent',
  z
    .object({
      event: z.literal('textComponentStarted'),
      data: jsonText(
        z.strictObject({
          componentId: ComponentId,
          format: z.enum(['markdown']).meta({
            description: 'The format of the text content the deltas add to.',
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
          format: z.enum(['markdown']).optional(),
        }),
      ),
    })
    .meta({
      description: md`
        The next piece of a text component's text, added to the end of its last
        text content. A \`format\` different from the last text content's
        starts a new text content in that format.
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

export const StructuredComponentStartedEvent = named(
  'StructuredComponentStartedEvent',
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

export const StructuredComponentEvent = named(
  'StructuredComponentEvent',
  z
    .object({
      event: z.literal('structuredComponent'),
      data: jsonText(z.strictObject({ component: StructuredComponent })),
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
