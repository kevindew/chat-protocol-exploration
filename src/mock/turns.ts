// Turns a validated user message into the agent's next turn, checking a
// component response against the component it responds to.
import {
  isInteractive,
  type AssistantMessage,
  type ComponentResponse,
  type ComponentResponseInput,
  type InteractiveComponent,
  type NewUserMessage,
} from '../lib/api-types.ts';
import { error, invalid } from './http.ts';
import type { UserTurn } from './replies.ts';
import { latestAssistantMessage, type StoredConversation } from './store.ts';

type TurnResult = { turn: UserTurn } | { response: Response };

const openComponents = (message: AssistantMessage | undefined) =>
  (message?.components ?? [])
    .filter(isInteractive)
    .filter((c) => c.response === null);

/** What the end user chose, in words, as the user message's content. */
function responseAsText(
  component: InteractiveComponent,
  response: ComponentResponse,
) {
  if (component.type === 'confirmation' && response.type === 'confirmation') {
    return response.confirmed ? component.confirmLabel : component.declineLabel;
  }
  if (component.type === 'confirmation') return '';
  const ids =
    response.type === 'single_select'
      ? [response.optionId]
      : response.type === 'multiple_select'
        ? response.optionIds
        : [];
  return component.options
    .filter((o) => ids.includes(o.id))
    .map((o) => o.label)
    .join(', ');
}

/** Why the response doesn't fit the component, if it doesn't. */
function responseProblem(
  component: InteractiveComponent,
  response: ComponentResponse,
) {
  if (response.type !== component.type) {
    return `response type must be ${component.type}`;
  }
  if (component.type === 'confirmation') return undefined;
  const optionIds = new Set(component.options.map((o) => o.id));
  const chosen =
    response.type === 'single_select'
      ? [response.optionId]
      : response.type === 'multiple_select'
        ? response.optionIds
        : [];
  if (chosen.some((id) => !optionIds.has(id))) {
    return 'response must only choose the component’s options';
  }
  const exclusive = component.options.find((o) => o.exclusive);
  if (exclusive && chosen.length > 1 && chosen.includes(exclusive.id)) {
    return `response can't choose ${exclusive.id} with other options`;
  }
  return undefined;
}

function componentResponseTurn(
  conversation: StoredConversation,
  input: ComponentResponseInput,
  closed: () => Response,
): TurnResult {
  const latest = latestAssistantMessage(conversation);
  if (latest?.id !== input.messageId) return { response: closed() };
  const component = latest.components
    ?.filter(isInteractive)
    .find((c) => c.id === input.componentId);
  if (!component) {
    return {
      response: invalid({
        componentId: [
          'componentId must name a component on the message that can be responded to',
        ],
      }),
    };
  }
  if (component.response !== null) return { response: closed() };

  const problem = responseProblem(component, input.response);
  if (problem) return { response: invalid({ response: [problem] }) };

  return {
    turn: {
      content: responseAsText(component, input.response),
      responding: { component, response: input.response },
      componentResponse: {
        messageId: input.messageId,
        componentId: input.componentId,
        response: input.response,
      },
    },
  };
}

/**
 * A client without components answers in words. When the words match an
 * option of a component that's still open, the agent takes them as that
 * answer, though nothing structured is recorded.
 */
function textTurn(conversation: StoredConversation, content: string): UserTurn {
  const words = content.trim().toLowerCase();
  for (const component of openComponents(
    latestAssistantMessage(conversation),
  )) {
    if (component.type === 'confirmation') {
      const confirmed = component.confirmLabel.toLowerCase() === words;
      if (confirmed || component.declineLabel.toLowerCase() === words) {
        return {
          content,
          responding: {
            component,
            response: { type: 'confirmation', confirmed },
          },
        };
      }
      continue;
    }
    const option = component.options.find(
      (o) => o.label.toLowerCase() === words,
    );
    if (option) {
      const response: ComponentResponse =
        component.type === 'single_select'
          ? { type: 'single_select', optionId: option.id }
          : { type: 'multiple_select', optionIds: [option.id] };
      return { content, responding: { component, response } };
    }
  }
  return { content };
}

export function turnFor(
  conversation: StoredConversation,
  input: NewUserMessage,
  version: Parameters<typeof error>[2],
): TurnResult {
  if (input.type === 'component_response') {
    return componentResponseTurn(conversation, input, () =>
      error(409, 'The component can no longer be responded to', version),
    );
  }
  return { turn: textTurn(conversation, input.content) };
}
