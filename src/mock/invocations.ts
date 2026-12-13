// Invokes the mock agent with a user message, streams the assistant message
// it writes, and stores the exchange when the invocation succeeds.
import { randomUUID } from 'node:crypto';
import type {
  ApiVersion,
  AssistantMessage,
  ComponentResponse,
  ReceivedUserMessage,
  StreamEvent,
  TextComponent,
} from '../lib/api-types.ts';
import { textContent } from '../lib/api-types.ts';
import { formatServerSentEvent } from '../lib/event-stream.ts';
import { storedAssistantMessage } from '../lib/exchange.ts';
import { presentEvents, type StoredMessage } from '../lib/versioned.ts';
import {
  agentOutput,
  buildComponent,
  listStream,
  type ComponentSpec,
  type Turn,
} from './agent.ts';
import { STREAM_MEDIA_TYPE, withVersion } from '../lib/media-types.ts';
import { conversationPath, type StoredConversation } from './store.ts';

export type UserTurn = Turn & {
  /** The user message's response to a component, if it is one. */
  response?: ComponentResponse;
  /** The assistant message the response is recorded on. */
  respondingTo?: AssistantMessage;
};

export type StreamTiming = {
  /** The pause between deltas. The agent "thinks" for ten of these first. */
  delayMs: number;
};

/** Splits text into chunks of a few words, as a model streams it. */
const chunk = (text: string) => text.match(/(\S+\s*){1,3}|\s+/g) ?? [];

const now = () => new Date().toISOString();

/** A component's events: streamed a list item at a time, or sent whole. */
function componentEvents(spec: ComponentSpec): StreamEvent[] {
  const componentId = randomUUID();
  const stream = listStream(spec);
  if (!stream) {
    return [
      {
        event: 'structuredComponent',
        data: { component: buildComponent(spec, componentId) },
      },
    ];
  }
  return [
    {
      event: 'structuredComponentStarted',
      data: {
        componentId,
        component: spec.component,
        data: { ...spec.data, [stream.list]: [] },
        fallback: [textContent(stream.head, 'markdown')],
      },
    },
    ...stream.items.map(({ value, line }, index): StreamEvent => ({
      event: 'structuredComponentDelta',
      data: {
        componentId,
        patch: [{ op: 'add', path: `/${stream.list}/-`, value }],
        fallback: index > 0 ? `\n${line}` : line,
      },
    })),
    { event: 'structuredComponentEnded', data: { componentId } },
  ];
}

function textEvents(text: string, whole = false, ended = true): StreamEvent[] {
  const componentId = randomUUID();
  if (whole) {
    return [
      {
        event: 'textComponent',
        data: {
          component: {
            id: componentId,
            type: 'textComponent',
            content: [textContent(text, 'markdown')],
          },
        },
      },
    ];
  }
  return [
    {
      event: 'textComponentStarted',
      data: { componentId, format: 'markdown' },
    },
    ...chunk(text).map((delta): StreamEvent => ({
      event: 'textComponentDelta',
      data: { componentId, delta },
    })),
    ...(ended
      ? [{ event: 'textComponentEnded', data: { componentId } } as const]
      : []),
  ];
}

/**
 * The agent's events for a turn, up to `invokeFailed` if it fails. A turn
 * that succeeds ends with `invokeSucceeded`, which the stream adds once it
 * knows when the messages are stored.
 */
function invocationEvents(
  conversation: StoredConversation,
  turn: UserTurn,
  isNewConversation: boolean,
): { messageId: string; events: StreamEvent[] } {
  const { text, whole, components = [], failAfter } = agentOutput(turn);
  const messageId = randomUUID();
  const activityId = randomUUID();
  const events: StreamEvent[] = [];

  if (isNewConversation) {
    events.push({
      event: 'metadata',
      data: {
        type: 'conversation',
        data: {
          conversationId: conversation.id,
          createdAt: conversation.createdAt,
        },
      },
    });
  }
  events.push({
    event: 'invokeStarted',
    data: { messageId, receivedAt: now() },
  });
  if (!whole) {
    events.push(
      {
        event: 'activitySnapshot',
        data: {
          activityId,
          type: 'status',
          data: { text: 'Searching guidance' },
        },
      },
      {
        event: 'activitySnapshot',
        data: { activityId, type: 'status', data: null },
      },
    );
  }

  if (failAfter !== undefined) {
    events.push(...textEvents(text.slice(0, failAfter), false, false), {
      event: 'invokeFailed',
      data: { error: 'The agent could not finish the message' },
    });
  } else {
    events.push(
      ...textEvents(text, whole),
      ...components.flatMap(componentEvents),
    );
  }
  return { messageId, events };
}

/** The end of a successful stream, with when the messages are stored. */
function succeededEvent(
  conversation: StoredConversation,
  messageId: string,
  firstOutputAt: string | undefined,
): StreamEvent {
  const createdAt = now();
  return {
    event: 'invokeSucceeded',
    data: {
      messageId,
      feedbackUrl: `${conversationPath(conversation.id)}/messages/${messageId}/feedback`,
      firstOutputAt: firstOutputAt ?? createdAt,
      createdAt,
    },
  };
}

const asText = (text: string): TextComponent => ({
  id: randomUUID(),
  type: 'textComponent',
  content: [textContent(text, 'plain')],
});

/** Whether an event sends some of the assistant message itself. */
const isOutput = (event: StreamEvent) =>
  /^(text|structured|unsupported)Component/.test(event.event);

/** Stores the exchange, as the API does when the invocation succeeds. */
function storeExchange(
  conversation: StoredConversation,
  userMessage: ReceivedUserMessage,
  events: StreamEvent[],
  turn: UserTurn,
) {
  const assistantMessage = storedAssistantMessage(events);
  const { createdAt } = assistantMessage;
  const stored: StoredMessage =
    'response' in userMessage
      ? { ...userMessage, createdAt, inWords: asText(turn.content) }
      : { ...userMessage, createdAt };

  if (turn.response && turn.respondingTo) {
    turn.respondingTo.responses = [
      ...(turn.respondingTo.responses ?? []),
      {
        ...turn.response,
        userMessageId: userMessage.id,
        createdAt: userMessage.receivedAt,
      },
    ];
    turn.respondingTo.updatedAt = createdAt;
  }
  conversation.messages.push(stored, assistantMessage);
  conversation.lastActivityAt = createdAt;
}

const sleep = (ms: number) =>
  ms > 0
    ? new Promise((resolve) => setTimeout(resolve, ms))
    : Promise.resolve();

/** How long to wait before sending an event, to look like a live agent. */
function pauseBefore(event: StreamEvent, { delayMs }: StreamTiming) {
  switch (event.event) {
    case 'activitySnapshot':
      // Clearing the activity: the agent has been searching.
      return event.data.data === null ? delayMs * 10 : 0;
    case 'textComponentDelta':
      return delayMs;
    case 'structuredComponentDelta':
    case 'structuredComponent':
      return delayMs * 3;
    default:
      return 0;
  }
}

export function streamInvocation({
  conversation,
  turn,
  version,
  timing,
  isNewConversation = false,
  headers = {},
}: {
  conversation: StoredConversation;
  turn: UserTurn;
  version: ApiVersion;
  timing: StreamTiming;
  isNewConversation?: boolean;
  headers?: Record<string, string>;
}): Response {
  const fields = {
    id: randomUUID(),
    type: 'message',
    messageType: 'user',
    receivedAt: now(),
  } as const;
  const userMessage: ReceivedUserMessage = turn.response
    ? { ...fields, response: turn.response }
    : { ...fields, components: [asText(turn.content)] };
  const { messageId, events } = invocationEvents(
    conversation,
    turn,
    isNewConversation,
  );
  const failed = events.at(-1)?.event === 'invokeFailed';
  const encoder = new TextEncoder();
  let cancelled = false;
  conversation.invoking = true;

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: StreamEvent) =>
        controller.enqueue(
          encoder.encode(
            formatServerSentEvent({
              event: event.event,
              data: JSON.stringify(event.data),
            }),
          ),
        );
      let firstOutputAt: string | undefined;
      for (const event of presentEvents(events, version)) {
        await sleep(pauseBefore(event, timing));
        if (cancelled) return;
        if (isOutput(event)) firstOutputAt ??= now();
        send(event);
      }
      if (!failed) {
        const succeeded = succeededEvent(
          conversation,
          messageId,
          firstOutputAt,
        );
        storeExchange(conversation, userMessage, [...events, succeeded], turn);
        send(succeeded);
      }
      conversation.invoking = false;
      controller.close();
    },
    cancel() {
      // A client that hangs up loses the message, and nothing is stored.
      cancelled = true;
      conversation.invoking = false;
    },
  });

  return new Response(body, {
    status: isNewConversation ? 201 : 200,
    headers: {
      'Content-Type': withVersion(STREAM_MEDIA_TYPE, version),
      'Cache-Control': 'no-cache',
      ...headers,
    },
  });
}
