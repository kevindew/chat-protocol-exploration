// Presents messages and reply events in an API version's shape.
//
// The API stores everything in its latest shape and adapts it on the way
// out, so one conversation reads correctly in every version. A version
// before components gets each component written into the message's
// Markdown, so the end user can still answer it in words.
import type {
  ApiVersion,
  Component,
  Message,
  ReplyEvent,
} from './api-types.ts';

export const COMPONENTS_SINCE: ApiVersion = '2027-03-01';

export const supportsComponents = (version: ApiVersion) =>
  version >= COMPONENTS_SINCE;

const componentAsText = (component: Component) => {
  if (component.type === 'confirmation') {
    return `${component.prompt}\n\nReply "${component.confirmLabel}" or "${component.declineLabel}".`;
  }
  const options = component.options.map((o) => `- ${o.label}`).join('\n');
  return `${component.prompt}\n\n${options}`;
};

export const componentsAsText = (components: Component[] = []) =>
  components.map((c) => `\n\n${componentAsText(c)}`).join('');

export function presentMessage(message: Message, version: ApiVersion) {
  if (supportsComponents(version)) return message;
  if (message.role === 'user') {
    const { componentResponse, ...rest } = message;
    return rest;
  }
  const { components, ...rest } = message;
  return { ...rest, content: rest.content + componentsAsText(components) };
}

export function presentEvents(
  events: ReplyEvent[],
  version: ApiVersion,
): ReplyEvent[] {
  if (supportsComponents(version)) return events;

  const components: Component[] = [];
  return events.flatMap((event): ReplyEvent[] => {
    switch (event.event) {
      case 'user_message.received': {
        const { componentResponse, ...data } = event.data;
        return [{ event: event.event, data }];
      }
      case 'assistant_message.component':
        components.push(event.data.component);
        return [];
      case 'assistant_message.completed':
        return components.length > 0
          ? [
              {
                event: 'assistant_message.delta',
                data: {
                  messageId: event.data.messageId,
                  delta: componentsAsText(components),
                },
              },
              event,
            ]
          : [event];
      default:
        return [event];
    }
  });
}
