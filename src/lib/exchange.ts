// Builds the messages of an exchange from its reply stream.
//
// The stream carries pieces of the exchange as they happen. Folding them in
// order gives the user message and the assistant message, the same entities
// the API stores and lists once the reply completes.
import type {
  AssistantMessage,
  Component,
  ReplyEvent,
  UserMessage,
} from './api-types.ts';

export type Exchange = {
  status: 'streaming' | 'completed' | 'failed';
  conversationId?: string;
  userMessage?: UserMessage;
  assistantMessage?: AssistantMessage;
  error?: string;
};

export const emptyExchange: Exchange = { status: 'streaming' };

export function applyReplyEvent(
  exchange: Exchange,
  { event, data }: ReplyEvent,
): Exchange {
  const assistant = exchange.assistantMessage;
  const withComponents = (components: Component[]): Exchange =>
    assistant
      ? { ...exchange, assistantMessage: { ...assistant, components } }
      : exchange;

  switch (event) {
    case 'conversation.created':
      return { ...exchange, conversationId: data.conversationId };
    case 'userMessage.received': {
      const { messageId, ...rest } = data;
      return {
        ...exchange,
        userMessage: { id: messageId, role: 'user', ...rest },
      };
    }
    case 'assistantMessage.started':
      return {
        ...exchange,
        assistantMessage: {
          id: data.messageId,
          role: 'assistant',
          createdAt: data.createdAt,
          components: [],
          feedback: null,
          feedbackUrl: null,
        },
      };
    case 'assistantMessage.textDelta': {
      const components = assistant?.components ?? [];
      return withComponents(
        appendText(components, data.componentId, data.delta),
      );
    }
    case 'assistantMessage.component':
      return withComponents([...(assistant?.components ?? []), data.component]);
    case 'assistantMessage.completed':
      return assistant
        ? {
            ...exchange,
            status: 'completed',
            assistantMessage: { ...assistant, feedbackUrl: data.feedbackUrl },
          }
        : exchange;
    case 'error':
      return { ...exchange, status: 'failed', error: data.error };
  }
}

/**
 * Adds a delta to the end of its text component, starting the component if
 * this is its first delta.
 */
function appendText(
  components: Component[],
  componentId: string,
  delta: string,
): Component[] {
  const last = components.at(-1);
  if (last?.type !== 'textComponent' || last.id !== componentId) {
    return [
      ...components,
      {
        id: componentId,
        type: 'textComponent',
        content: [{ type: 'markdown', text: delta }],
      },
    ];
  }
  const content = [...last.content];
  const end = content.at(-1);
  content[content.length - 1] = { ...end!, text: end!.text + delta };
  return [...components.slice(0, -1), { ...last, content }];
}

export const buildExchange = (events: ReplyEvent[]) =>
  events.reduce(applyReplyEvent, emptyExchange);

const START = 'userMessage.received,assistantMessage.started';
const MIDDLE = new Set([
  'assistantMessage.textDelta',
  'assistantMessage.component',
]);
const ENDS = ['assistantMessage.completed', 'error'];

/** What's wrong with the order of a reply stream's events, if anything. */
export function replyOrderProblems(eventNames: string[]): string[] {
  const problems = [];
  const body =
    eventNames[0] === 'conversation.created' ? eventNames.slice(1) : eventNames;
  if (body.slice(0, 2).join() !== START) {
    problems.push(`should start with ${START}`);
  }
  if (!ENDS.includes(eventNames.at(-1) ?? '')) {
    problems.push(`should end with one of ${ENDS.join(', ')}`);
  }
  if (!body.slice(2, -1).every((name) => MIDDLE.has(name))) {
    problems.push('only text deltas and components belong in the middle');
  }
  return problems;
}
