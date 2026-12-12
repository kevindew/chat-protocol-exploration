// Streams the mock agent's reply to a user message, and stores the exchange
// when it completes.
import { randomUUID } from 'node:crypto';
import type {
  ApiVersion,
  AssistantMessage,
  ComponentResponse,
  ReplyEvent,
} from '../lib/api-types.ts';
import { formatServerSentEvent } from '../lib/event-stream.ts';
import { buildExchange } from '../lib/exchange.ts';
import { presentEvents } from '../lib/versioned.ts';
import { buildComponent, reply, type Turn } from './agent.ts';
import { versionHeaders } from './http.ts';
import { conversationPath, type StoredConversation } from './store.ts';

export type UserTurn = Turn & {
  /** The user message's response to a component, if it is one. */
  response?: ComponentResponse;
  /** The assistant message the response is recorded on. */
  respondingTo?: AssistantMessage;
};

export type ReplyTiming = {
  /** The pause between deltas. The assistant "thinks" for ten of these first. */
  delayMs: number;
};

/** Splits text into chunks of a few words, as a model streams it. */
const chunk = (text: string) => text.match(/(\S+\s*){1,3}|\s+/g) ?? [];

const now = () => new Date().toISOString();

function replyEvents(
  conversation: StoredConversation,
  turn: UserTurn,
  isNewConversation: boolean,
): ReplyEvent[] {
  const { text, components = [], failAfter } = reply(turn);
  const assistantId = randomUUID();
  const streamed = failAfter === undefined ? text : text.slice(0, failAfter);
  const events: ReplyEvent[] = [];

  if (isNewConversation) {
    events.push({
      event: 'conversation.created',
      data: {
        conversationId: conversation.id,
        createdAt: conversation.createdAt,
      },
    });
  }
  const textId = randomUUID();
  events.push(
    {
      event: 'userMessage.received',
      data: {
        messageId: randomUUID(),
        createdAt: now(),
        components: [
          {
            id: randomUUID(),
            type: 'textComponent',
            content: [{ type: 'plain', text: turn.content }],
          },
        ],
        ...(turn.response && { response: turn.response }),
      },
    },
    {
      event: 'assistantMessage.started',
      data: { messageId: assistantId, createdAt: now() },
    },
    ...chunk(streamed).map((delta): ReplyEvent => ({
      event: 'assistantMessage.textDelta',
      data: { messageId: assistantId, componentId: textId, delta },
    })),
  );

  if (failAfter !== undefined) {
    events.push({
      event: 'error',
      data: { error: 'The assistant could not finish its reply' },
    });
    return events;
  }
  return [
    ...events,
    ...components.map((spec): ReplyEvent => ({
      event: 'assistantMessage.component',
      data: {
        messageId: assistantId,
        component: buildComponent(spec, randomUUID()),
      },
    })),
    {
      event: 'assistantMessage.completed',
      data: {
        messageId: assistantId,
        feedbackUrl: `${conversationPath(conversation.id)}/messages/${assistantId}/feedback`,
      },
    },
  ];
}

/** Stores the exchange the events describe, as the API does on completion. */
function storeExchange(
  conversation: StoredConversation,
  events: ReplyEvent[],
  turn: UserTurn,
) {
  const { userMessage, assistantMessage } = buildExchange(events);
  if (!userMessage || !assistantMessage) return;

  if (turn.response && turn.respondingTo) {
    turn.respondingTo.responses = [
      ...(turn.respondingTo.responses ?? []),
      {
        ...turn.response,
        userMessageId: userMessage.id,
        createdAt: userMessage.createdAt,
      },
    ];
  }
  conversation.messages.push(userMessage, assistantMessage);
  conversation.updatedAt = assistantMessage.createdAt;
}

const sleep = (ms: number) =>
  ms > 0
    ? new Promise((resolve) => setTimeout(resolve, ms))
    : Promise.resolve();

export function streamReply({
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
  timing: ReplyTiming;
  isNewConversation?: boolean;
  headers?: Record<string, string>;
}): Response {
  const events = replyEvents(conversation, turn, isNewConversation);
  const encoder = new TextEncoder();
  let cancelled = false;
  conversation.replyInProgress = true;

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const event of presentEvents(events, version)) {
        const pause =
          event.event === 'assistantMessage.textDelta'
            ? timing.delayMs
            : event.event === 'assistantMessage.started'
              ? timing.delayMs * 10
              : 0;
        await sleep(pause);
        if (cancelled) return;
        if (event.event === 'assistantMessage.completed') {
          storeExchange(conversation, events, turn);
        }
        controller.enqueue(
          encoder.encode(
            formatServerSentEvent({
              event: event.event,
              data: JSON.stringify(event.data),
            }),
          ),
        );
      }
      conversation.replyInProgress = false;
      controller.close();
    },
    cancel() {
      // A client that hangs up loses the reply, and nothing is stored.
      cancelled = true;
      conversation.replyInProgress = false;
    },
  });

  return new Response(body, {
    status: isNewConversation ? 201 : 200,
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      ...versionHeaders(version),
      ...headers,
    },
  });
}
