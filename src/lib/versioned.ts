// Presents messages and stream events in an API version's shape.
//
// The API stores everything in its latest shape and adapts it on the way
// out, so one conversation reads correctly in every version. A structured
// component the version doesn't have is sent as an unsupported component,
// with its fallback, and responses to components are left out of versions
// before them.
import type {
  ApiVersion,
  AssistantMessage,
  Component,
  Message,
  StreamEvent,
  ComponentResponse,
  StructuredComponent,
  TextComponent,
  UserMessage,
} from './api-types.ts';

export const RESPONSES_SINCE: ApiVersion = '2027-03-01';

/** The version each kind of structured component arrived in. */
export const COMPONENT_SINCE: Record<
  StructuredComponent['component'],
  ApiVersion
> = {
  sources: '2026-12-01',
  callout: '2026-12-01',
  singleSelect: '2027-03-01',
  multipleSelect: '2027-03-01',
  confirmation: '2027-03-01',
  guardrailTriggered: '2027-03-01',
  assumptions: '2027-03-01',
  accordion: '2027-03-01',
  guidingQuestion: '2027-03-01',
  actions: '2027-03-01',
  weather: '2027-06-01',
  booking: '2027-06-01',
  refund: '2027-06-01',
  itinerary: '2027-06-01',
  table: '2027-06-01',
  barChart: '2027-06-01',
  mortgageCalculator: '2027-06-01',
};

export const supportsResponses = (version: ApiVersion) =>
  version >= RESPONSES_SINCE;

export const supportsComponent = (name: string, version: ApiVersion) => {
  const since = COMPONENT_SINCE[name as StructuredComponent['component']];
  return since !== undefined && version >= since;
};

export function presentComponent<T extends Component>(
  component: T,
  version: ApiVersion,
): T | Extract<Component, { type: 'unsupportedComponent' }> {
  if (
    component.type !== 'structuredComponent' ||
    supportsComponent(component.component, version)
  ) {
    return component;
  }
  const { id, component: name, fallback } = component;
  return { id, type: 'unsupportedComponent', component: name, fallback };
}

/**
 * A message as the API keeps it, in the latest shape. A response also keeps
 * what the end user chose, in words, for versions without responses.
 */
export type StoredMessage =
  | AssistantMessage
  | (UserMessage & { components: TextComponent[] })
  | (UserMessage & { response: ComponentResponse; inWords: TextComponent });

/** A stored message as the latest version gives it. */
export function published(message: StoredMessage): Message {
  if (!('inWords' in message)) return message;
  const { inWords: _, ...rest } = message;
  return rest;
}

export function presentMessage(stored: StoredMessage, version: ApiVersion) {
  if ('inWords' in stored && !supportsResponses(version)) {
    const { response: _, inWords, ...rest } = stored;
    return { ...rest, components: [inWords] };
  }
  const message = published(stored);
  if (message.messageType === 'user') return message;
  const components = message.components.map((c) =>
    presentComponent(c, version),
  );
  if (supportsResponses(version)) return { ...message, components };
  const { responses, ...rest } = message;
  return { ...rest, components };
}

/**
 * Presents a stream's events in a version's shape. A structured component
 * the version doesn't have streams as an unsupported component: only its
 * fallback is sent, so patches and snapshots of its data are left out.
 */
export function presentEvents(
  events: StreamEvent[],
  version: ApiVersion,
): StreamEvent[] {
  const unsupported = new Set<string>();
  return events.flatMap((event): StreamEvent[] => {
    switch (event.event) {
      case 'structuredComponent': {
        const component = presentComponent(event.data.component, version);
        return component.type === 'unsupportedComponent'
          ? [{ event: 'unsupportedComponent', data: { component } }]
          : [event];
      }
      case 'structuredComponentStarted': {
        if (supportsComponent(event.data.component, version)) return [event];
        const { componentId, component, fallback } = event.data;
        unsupported.add(componentId);
        return [
          {
            event: 'unsupportedComponentStarted',
            data: { componentId, component, ...(fallback && { fallback }) },
          },
        ];
      }
      case 'structuredComponentDelta': {
        if (!unsupported.has(event.data.componentId)) return [event];
        const { componentId, fallback } = event.data;
        return fallback
          ? [
              {
                event: 'unsupportedComponentDelta',
                data: { componentId, fallback },
              },
            ]
          : [];
      }
      case 'structuredComponentSnapshot':
        return unsupported.has(event.data.componentId) ? [] : [event];
      case 'structuredComponentEnded':
        return unsupported.has(event.data.componentId)
          ? [{ event: 'unsupportedComponentEnded', data: event.data }]
          : [event];
      default:
        return [event];
    }
  });
}
