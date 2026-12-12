// Presents messages and reply events in an API version's shape.
//
// The API stores everything in its latest shape and adapts it on the way
// out, so one conversation reads correctly in every version. A structured
// component the version doesn't have is sent as an unsupported component,
// with its fallback, and responses to components are left out of versions
// before them.
import type {
  ApiVersion,
  Component,
  Message,
  ReplyEvent,
  StructuredComponent,
} from './api-types.ts';

export const RESPONSES_SINCE: ApiVersion = '2027-03-01';

/** The version each kind of structured component arrived in. */
const COMPONENT_SINCE: Record<StructuredComponent['component'], ApiVersion> = {
  sources: '2026-12-01',
  callout: '2026-12-01',
  singleSelect: '2027-03-01',
  multipleSelect: '2027-03-01',
  confirmation: '2027-03-01',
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

export function presentMessage(message: Message, version: ApiVersion) {
  if (message.role === 'user') {
    if (supportsResponses(version)) return message;
    const { response, ...rest } = message;
    return rest;
  }
  const components = message.components.map((c) =>
    presentComponent(c, version),
  );
  if (supportsResponses(version)) return { ...message, components };
  const { responses, ...rest } = message;
  return { ...rest, components };
}

export function presentEvents(
  events: ReplyEvent[],
  version: ApiVersion,
): ReplyEvent[] {
  return events.map((event): ReplyEvent => {
    switch (event.event) {
      case 'userMessage.received': {
        if (supportsResponses(version)) return event;
        const { response, ...data } = event.data;
        return { event: event.event, data };
      }
      case 'assistantMessage.component':
        return {
          event: event.event,
          data: {
            ...event.data,
            component: presentComponent(event.data.component, version),
          },
        };
      default:
        return event;
    }
  });
}
