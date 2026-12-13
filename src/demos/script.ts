// Scripts a demo conversation: the end user's messages, the stream of
// events for each assistant message, and the messages the API stores.
// Ids and times are made from the demo's name, so a demo is the same
// every time the site is built.
import type {
  AssistantMessage,
  ComponentResponse,
  Message,
  ReceivedUserMessage,
  StreamEvent,
  StructuredComponent,
  TextComponent,
  UserMessage,
} from '../lib/api-types.ts';
import { textContent } from '../lib/api-types.ts';
import { storedAssistantMessage } from '../lib/exchange.ts';
import { published, type StoredMessage } from '../lib/versioned.ts';

export type Turn = {
  /** What the end user said, or chose, in words. */
  said: string;
  /** The messages before this turn's user message, as the client has them. */
  history: Message[];
  /** The user message, with its `createdAt` only if the turn succeeds and stores it. */
  userMessage: ReceivedUserMessage | UserMessage;
  events: StreamEvent[];
};

/** Makes the events of one part of an assistant message. */
export type Part = (id: () => string) => StreamEvent[];

/** A UUID made from a string, so it's the same on every build. */
function uuid(seed: string) {
  let hex = '';
  for (let salt = 0; hex.length < 32; salt += 1) {
    let hash = 0x811c9dc5 ^ salt;
    for (const char of seed) {
      hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
    }
    // Mix the bits, so seeds that differ by a character look unrelated.
    hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
    hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
    hash ^= hash >>> 16;
    hex += (hash >>> 0).toString(16).padStart(8, '0');
  }
  const variant = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const START = Date.parse('2026-12-12T10:00:00.000Z');

export class Script {
  readonly turns: Turn[] = [];
  readonly messages: StoredMessage[] = [];
  #name: string;
  #count = 0;
  #time = START;
  #conversationId: string;

  constructor(name: string) {
    this.#name = name;
    this.#conversationId = this.id();
  }

  id = () => uuid(`${this.#name}:${(this.#count += 1)}`);

  #at(seconds: number) {
    this.#time += seconds * 1000;
    return new Date(this.#time).toISOString();
  }

  /**
   * One turn: the end user's message, then the assistant's message made of
   * `parts`. A failed invocation stores neither message.
   */
  turn(
    said: string | { text: string; response: ComponentResponse },
    parts: Part[],
    { fail }: { fail?: string } = {},
  ) {
    const text = typeof said === 'string' ? said : said.text;
    const response = typeof said === 'string' ? undefined : said.response;
    const userId = this.id();
    const textId = this.id();
    const receivedAt = this.#at(20);
    const messageId = this.id();
    const events: StreamEvent[] = [
      { event: 'invokeStarted', data: { messageId, receivedAt: this.#at(1) } },
      ...parts.flatMap((part) => part(this.id)),
      fail
        ? { event: 'invokeFailed', data: { error: fail } }
        : {
            event: 'invokeSucceeded',
            data: {
              messageId,
              feedbackUrl: `/conversations/${this.#conversationId}/messages/${messageId}/feedback`,
              firstOutputAt: this.#at(1),
              createdAt: this.#at(5),
            },
          },
    ];
    const asText: TextComponent = {
      id: textId,
      type: 'textComponent',
      content: [textContent(text, 'plain')],
    };
    const fields = {
      id: userId,
      type: 'message',
      messageType: 'user',
      receivedAt,
    } as const;
    const received: ReceivedUserMessage = response
      ? { ...fields, response }
      : { ...fields, components: [asText] };
    const last = events.at(-1)!;
    const createdAt =
      last.event === 'invokeSucceeded' ? last.data.createdAt : undefined;
    if (response && createdAt) this.#record(response, received, createdAt);
    this.turns.push({
      said: text,
      history: this.messages.map(published),
      userMessage: createdAt ? { ...received, createdAt } : received,
      events,
    });
    if (createdAt) {
      const stored: StoredMessage = response
        ? { ...fields, createdAt, response, inWords: asText }
        : { ...fields, createdAt, components: [asText] };
      this.messages.push(stored, storedAssistantMessage(events));
    }
    return this;
  }

  /** The id of the latest stored component of a kind, to respond to. */
  latest(component: StructuredComponent['component']) {
    const found = this.messages
      .flatMap((m) => (m.messageType === 'assistant' ? m.components : []))
      .findLast(
        (c) => c.type === 'structuredComponent' && c.component === component,
      );
    if (!found) throw new Error(`No ${component} in ${this.#name}`);
    return found.id;
  }

  /** Records a response on the assistant message with the component. */
  #record(
    response: ComponentResponse,
    userMessage: ReceivedUserMessage,
    createdAt: string,
  ) {
    const message = this.messages.find(
      (m): m is AssistantMessage =>
        m.messageType === 'assistant' &&
        m.components.some((c) => c.id === response.componentId),
    );
    if (!message) throw new Error(`No component ${response.componentId}`);
    message.responses = [
      ...(message.responses ?? []),
      {
        ...response,
        userMessageId: userMessage.id,
        createdAt: userMessage.receivedAt,
      },
    ];
    message.updatedAt = createdAt;
  }
}

/** Markdown text, streamed a few words at a time. */
export const text =
  (markdown: string): Part =>
  (id) => {
    const componentId = id();
    const words = markdown.match(/\S+\s*/g) ?? [];
    const deltas: string[] = [];
    for (let i = 0; i < words.length; i += 6) {
      deltas.push(words.slice(i, i + 6).join(''));
    }
    return [
      {
        event: 'textComponentStarted',
        data: { componentId, format: 'markdown' },
      },
      ...deltas.map((delta): StreamEvent => ({
        event: 'textComponentDelta',
        data: { componentId, delta },
      })),
      { event: 'textComponentEnded', data: { componentId } },
    ];
  };

type Data<Name> = Extract<StructuredComponent, { component: Name }>['data'];

/** A structured component sent whole. */
export const whole =
  <Name extends StructuredComponent['component']>(
    component: Name,
    data: Data<Name>,
    fallback: string,
  ): Part =>
  (id) => [
    {
      event: 'structuredComponent',
      data: {
        component: {
          id: id(),
          type: 'structuredComponent',
          component,
          data,
          fallback: [textContent(fallback, 'markdown')],
        } as StructuredComponent,
      },
    },
  ];

/**
 * A structured component whose list streams an item at a time, each item
 * with a patch to the data and a line of the fallback.
 */
export const streamedList =
  <Name extends StructuredComponent['component'], Item>(
    component: Name,
    data: Data<Name>,
    {
      list,
      head,
      line,
      stopAfter,
    }: {
      list: string;
      head: string;
      line: (item: Item) => string;
      /** Ends the part after this many items, for a failed invocation. */
      stopAfter?: number;
    },
  ): Part =>
  (id) => {
    const componentId = id();
    const items = (data as unknown as Record<string, Item[]>)[list]!;
    const shown = items.slice(0, stopAfter ?? items.length);
    return [
      {
        event: 'structuredComponentStarted',
        data: {
          componentId,
          component,
          data: { ...data, [list]: [] },
          fallback: [textContent(head, 'markdown')],
        },
      },
      ...shown.map((item, index): StreamEvent => ({
        event: 'structuredComponentDelta',
        data: {
          componentId,
          patch: [{ op: 'add', path: `/${list}/-`, value: item }],
          fallback: `${index > 0 ? '\n' : ''}- ${line(item)}`,
        },
      })),
      ...(stopAfter === undefined
        ? [
            {
              event: 'structuredComponentEnded',
              data: { componentId },
            } as const,
          ]
        : []),
    ];
  };

/** What the agent is doing, as a status that changes and then clears. */
export const status =
  (...texts: string[]): Part =>
  (id) => {
    const activityId = id();
    const [first, ...rest] = texts;
    return [
      {
        event: 'activitySnapshot',
        data: { activityId, type: 'status', data: { text: first! } },
      },
      ...rest.map((text): StreamEvent => ({
        event: 'activityDelta',
        data: {
          activityId,
          patch: [{ op: 'replace', path: '/text', value: text }],
        },
      })),
      {
        event: 'activitySnapshot',
        data: { activityId, type: 'status', data: null },
      },
    ];
  };
