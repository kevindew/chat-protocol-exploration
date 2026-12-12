// Turns a validated user message into the agent's next turn, checking a
// response against the component it responds to.
import {
  takesResponses,
  textOf,
  type AssistantMessage,
  type ComponentResponse,
  type RespondableComponent,
  type NewUserMessage,
} from '../lib/api-types.ts';
import { error, invalid } from './http.ts';
import type { UserTurn } from './invocations.ts';
import { latestAssistantMessage, type StoredConversation } from './store.ts';

type TurnResult = { turn: UserTurn } | { response: Response };

const chosenIds = (response: ComponentResponse) =>
  response.component === 'singleSelect'
    ? [response.data.optionId]
    : response.component === 'multipleSelect'
      ? response.data.optionIds
      : [];

/** What the end user chose, in words, as the user message's text. */
function responseAsText(
  component: RespondableComponent,
  response: ComponentResponse,
) {
  if (component.component === 'confirmation') {
    const confirmed =
      response.component === 'confirmation' && response.data.confirmed;
    return confirmed
      ? component.data.confirmLabel
      : component.data.declineLabel;
  }
  const ids = chosenIds(response);
  return component.data.options
    .filter((o) => ids.includes(o.id))
    .map((o) => o.label)
    .join(', ');
}

/** Why the response doesn't fit the component, if it doesn't. */
function responseProblem(
  component: RespondableComponent,
  response: ComponentResponse,
) {
  if (response.component !== component.component) {
    return `response.component must be ${component.component}`;
  }
  if (component.component === 'confirmation') return undefined;
  const optionIds = new Set(component.data.options.map((o) => o.id));
  const chosen = chosenIds(response);
  if (chosen.some((id) => !optionIds.has(id))) {
    return 'response must only choose the component’s options';
  }
  const exclusive = component.data.options.find((o) => o.exclusive);
  if (exclusive && chosen.length > 1 && chosen.includes(exclusive.id)) {
    return `response can't choose ${exclusive.id} with other options`;
  }
  return undefined;
}

/** The assistant message holding the component, and the component. */
function findComponent(conversation: StoredConversation, id: string) {
  for (const message of conversation.messages) {
    if (message.messageType !== 'assistant') continue;
    const component = message.components.find((c) => c.id === id);
    if (component) return { message, component };
  }
  return undefined;
}

/**
 * Whether the component accepts a response now. There's no rule for every
 * component, but as is normal, the mock's only accept responses while
 * they're on the latest assistant message.
 */
const acceptsResponses = (
  conversation: StoredConversation,
  message: AssistantMessage,
) => latestAssistantMessage(conversation)?.id === message.id;

function responseTurn(
  conversation: StoredConversation,
  response: ComponentResponse,
  closed: () => Response,
): TurnResult {
  const found = findComponent(conversation, response.componentId);
  if (!found || !takesResponses(found.component)) {
    return {
      response: invalid({
        'response.componentId': [
          'response.componentId must name a component that can be responded to',
        ],
      }),
    };
  }
  const { message, component } = found;
  if (!acceptsResponses(conversation, message)) return { response: closed() };

  const problem = responseProblem(component, response);
  if (problem) return { response: invalid({ response: [problem] }) };

  return {
    turn: {
      content: responseAsText(component, response),
      responding: { component, response },
      response,
      respondingTo: message,
    },
  };
}

/**
 * A client on a version without a component answers in words. When the
 * words match an option of a component on the latest message, the agent
 * takes them as that answer, though no response is recorded.
 */
function textTurn(conversation: StoredConversation, content: string): UserTurn {
  const words = content.trim().toLowerCase();
  const components = (
    latestAssistantMessage(conversation)?.components ?? []
  ).filter(takesResponses);
  for (const component of components) {
    const base = {
      type: 'componentResponse',
      componentId: component.id,
    } as const;
    if (component.component === 'confirmation') {
      const { confirmLabel, declineLabel } = component.data;
      const confirmed = confirmLabel.toLowerCase() === words;
      if (confirmed || declineLabel.toLowerCase() === words) {
        return {
          content,
          responding: {
            component,
            response: {
              ...base,
              component: 'confirmation',
              data: { confirmed },
            },
          },
        };
      }
      continue;
    }
    const option = component.data.options.find(
      (o) => o.label.toLowerCase() === words,
    );
    if (option) {
      const response: ComponentResponse =
        component.component === 'singleSelect'
          ? {
              ...base,
              component: 'singleSelect',
              data: { optionId: option.id },
            }
          : {
              ...base,
              component: 'multipleSelect',
              data: { optionIds: [option.id] },
            };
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
  if ('response' in input) {
    return responseTurn(conversation, input.response, () =>
      error(409, "The component doesn't accept responses now", version),
    );
  }
  return { turn: textTurn(conversation, textOf(input.content)) };
}
