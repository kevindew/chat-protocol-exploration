// Builds the messages of an exchange from its reply stream.
//
// The stream carries pieces of the exchange as they happen. Folding them in
// order gives the user message and the assistant message, the same entities
// the API stores and lists once the reply completes.
import type { AssistantMessage, ReplyEvent, UserMessage } from './api-types.ts';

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
  switch (event) {
    case 'conversation.created':
      return { ...exchange, conversationId: data.conversationId };
    case 'user_message.received': {
      const { messageId, ...rest } = data;
      return {
        ...exchange,
        userMessage: { id: messageId, role: 'user', ...rest },
      };
    }
    case 'assistant_message.started':
      return {
        ...exchange,
        assistantMessage: {
          id: data.messageId,
          role: 'assistant',
          content: '',
          createdAt: data.createdAt,
          feedback: null,
          feedbackUrl: null,
        },
      };
    case 'assistant_message.delta':
      return assistant
        ? {
            ...exchange,
            assistantMessage: {
              ...assistant,
              content: assistant.content + data.delta,
            },
          }
        : exchange;
    case 'assistant_message.component':
      return assistant
        ? {
            ...exchange,
            assistantMessage: {
              ...assistant,
              components: [...(assistant.components ?? []), data.component],
            },
          }
        : exchange;
    case 'assistant_message.completed':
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

export const buildExchange = (events: ReplyEvent[]) =>
  events.reduce(applyReplyEvent, emptyExchange);

const START = 'user_message.received,assistant_message.started';
const MIDDLE =
  /^(assistant_message\.delta ?)*(assistant_message\.component ?)*$/;
const ENDS = ['assistant_message.completed', 'error'];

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
  if (!MIDDLE.test(body.slice(2, -1).join(' '))) {
    problems.push('only deltas, then components, belong in the middle');
  }
  return problems;
}
