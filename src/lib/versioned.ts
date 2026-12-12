// Presents messages and reply events in an API version's shape.
//
// The API stores everything in its latest shape and adapts it on the way
// out, so one conversation reads correctly in every version. Every version
// shows components to read, such as sources. A version before interactive
// components gets each one written into the message's Markdown instead, so
// the end user can still answer it in words.
import {
  isInteractive,
  type ApiVersion,
  type InteractiveComponent,
  type Message,
  type ReplyEvent,
} from './api-types.ts';

export const INTERACTIVE_SINCE: ApiVersion = '2027-03-01';

export const supportsInteractive = (version: ApiVersion) =>
  version >= INTERACTIVE_SINCE;

const componentAsText = (component: InteractiveComponent) => {
  if (component.type === 'confirmation') {
    return `${component.prompt}\n\nReply "${component.confirmLabel}" or "${component.declineLabel}".`;
  }
  const options = component.options.map((o) => `- ${o.label}`).join('\n');
  return `${component.prompt}\n\n${options}`;
};

export const componentsAsText = (components: InteractiveComponent[] = []) =>
  components.map((c) => `\n\n${componentAsText(c)}`).join('');

export function presentMessage(message: Message, version: ApiVersion) {
  if (supportsInteractive(version)) return message;
  if (message.role === 'user') {
    const { componentResponse, ...rest } = message;
    return rest;
  }
  const { components = [], ...rest } = message;
  const shown = components.filter((c) => !isInteractive(c));
  return {
    ...rest,
    content: rest.content + componentsAsText(components.filter(isInteractive)),
    ...(shown.length > 0 && { components: shown }),
  };
}

export function presentEvents(
  events: ReplyEvent[],
  version: ApiVersion,
): ReplyEvent[] {
  if (supportsInteractive(version)) return events;

  const components: InteractiveComponent[] = [];
  return events.flatMap((event): ReplyEvent[] => {
    switch (event.event) {
      case 'user_message.received': {
        const { componentResponse, ...data } = event.data;
        return [{ event: event.event, data }];
      }
      case 'assistant_message.component':
        if (!isInteractive(event.data.component)) return [event];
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
