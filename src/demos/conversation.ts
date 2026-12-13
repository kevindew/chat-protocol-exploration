// Puts a demo conversation together from what goes over the wire: the
// requests the client sends and the events of each stream. From those it
// builds the messages the API stores, which listing them returns.
import type { z } from 'zod';
import type {
  CreateMessageV20270301,
  DataBlocksV20270301,
  MessagesV20270301,
  StreamEventV20270301,
  TextContent,
} from '../schemas/index.ts';

// The demos use 2027-03-01's types, as it has everything 2026-12-01 has.
// demos.test.ts checks each demo against its own version.
// What a client sends, so with defaults such as a text input's `format` left out.
export type MessageInput = z.input<typeof CreateMessageV20270301>;
export type ResponseInput = Extract<MessageInput, { type: 'responseInput' }>;
export type StreamEvent = z.infer<typeof StreamEventV20270301>;
export type Message = z.infer<typeof MessagesV20270301>;
export type UserMessage = Extract<Message, { messageType: 'user' }>;
export type AssistantMessage = Extract<Message, { messageType: 'assistant' }>;
export type AssistantBlock = AssistantMessage['blocks'][number];
export type DataBlock = z.infer<typeof DataBlocksV20270301>;
type TextBlock = Extract<AssistantBlock, { type: 'textBlock' }>;
type TextContentValue = z.infer<typeof TextContent>;

/** One request to add a message, and the stream that answers it. */
export type Exchange = {
  /** What the end user does, in words. */
  heading: string;
  input: MessageInput;
  events: StreamEvent[];
};

export type Demo = {
  slug: string;
  title: string;
  dataBlockType: DataBlock['dataBlockType'];
  version: '2026-12-01' | '2027-03-01';
  summary: string;
  conversationId: string;
  exchanges: Exchange[];
};

/** A UUID made from a string, so a demo is the same on every build. */
export function uuid(seed: string) {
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

/** Adds text to a text block, starting a new text content if the format changes. */
function appendText(
  block: TextBlock,
  delta: string,
  format: TextContentValue['format'],
): TextBlock {
  const last = block.content.at(-1);
  if (last?.format === format) {
    return {
      ...block,
      content: [
        ...block.content.slice(0, -1),
        { ...last, text: last.text + delta },
      ],
    };
  }
  return {
    ...block,
    content: [...block.content, { type: 'textContent', text: delta, format }],
  };
}

/**
 * The blocks a stream builds, in the order they start. The demos send data
 * blocks whole, so streamed data blocks aren't handled.
 */
export function blocksFromStream(events: StreamEvent[]): AssistantBlock[] {
  const blocks: AssistantBlock[] = [];
  const startedFormats = new Map<string, TextContentValue['format']>();
  for (const { data } of events) {
    switch (data.type) {
      case 'textBlockStartedEvent':
        startedFormats.set(data.blockId, data.format);
        blocks.push({ id: data.blockId, type: 'textBlock', content: [] });
        break;
      case 'textBlockDeltaEvent': {
        const index = blocks.findIndex((b) => b.id === data.blockId);
        const block = blocks[index];
        if (block?.type !== 'textBlock') {
          throw new Error(`No text block ${data.blockId} to add to`);
        }
        const format =
          data.format ??
          block.content.at(-1)?.format ??
          startedFormats.get(data.blockId)!;
        blocks[index] = appendText(block, data.delta, format);
        break;
      }
      case 'textBlockEvent':
      case 'dataBlockEvent':
        blocks.push(data.block);
        break;
      case 'dataBlockStartedEvent':
      case 'dataBlockDeltaEvent':
      case 'dataBlockEndedEvent':
        throw new Error('The demos send data blocks whole');
    }
  }
  return blocks;
}

const optionLabel = (
  block: Extract<
    DataBlock,
    { dataBlockType: 'singleSelect' | 'multipleSelect' }
  >,
  optionId: string,
) => {
  const option = block.data.options.find((o) => o.id === optionId);
  if (!option) throw new Error(`No option ${optionId} in block ${block.id}`);
  return option.label;
};

/** The text the API stores for a response: what the end user chose, in words. */
export function responseText(block: DataBlock, input: ResponseInput) {
  switch (block.dataBlockType) {
    case 'singleSelect':
      if (input.responseInputType === 'singleSelect') {
        return optionLabel(block, input.data.optionId);
      }
      break;
    case 'multipleSelect':
      if (input.responseInputType === 'multipleSelect') {
        return input.data.optionIds
          .map((id) => optionLabel(block, id))
          .join(', ');
      }
      break;
    case 'confirmation':
      if (input.responseInputType === 'confirmation') {
        return input.data.confirmed
          ? block.data.confirmLabel
          : block.data.declineLabel;
      }
      break;
  }
  throw new Error(
    `A ${input.responseInputType} response can't answer a ${block.dataBlockType} block`,
  );
}

const isDataBlock = (block: AssistantBlock): block is DataBlock =>
  block.type === 'dataBlock';

/** The data block a response answers, from the messages before it. */
export function blockAnswered(messages: Message[], input: ResponseInput) {
  const block = messages
    .flatMap((m) => (m.messageType === 'assistant' ? m.blocks : []))
    .filter(isDataBlock)
    .find((b) => b.id === input.blockId);
  if (!block) throw new Error(`No block ${input.blockId} to respond to`);
  return block;
}

const plain = (text: string): TextContentValue[] => [
  { type: 'textContent', text, format: 'plain' },
];

const START = Date.parse('2026-12-12T10:15:00.000Z');
const at = (seconds: number) => new Date(START + seconds * 1000).toISOString();

/**
 * The messages the API stores for a demo, in order: for each exchange, the
 * user message and the assistant message its stream built.
 */
export function storedMessages(demo: Demo): Message[] {
  const messages: Message[] = [];
  demo.exchanges.forEach(({ input, events }, i) => {
    const seed = `${demo.slug}:${i}`;
    // Each exchange starts a minute after the one before.
    const t = i * 60;
    const userMessage: UserMessage = {
      id: uuid(`${seed}:user`),
      type: 'message',
      messageType: 'user',
      receivedAt: at(t),
      createdAt: at(t + 6),
      blocks: [
        input.type === 'textInput'
          ? {
              id: uuid(`${seed}:user:block`),
              type: 'textBlock',
              content: plain(input.content),
            }
          : {
              id: uuid(`${seed}:user:block`),
              type: 'textResponseBlock',
              blockId: input.blockId,
              content: plain(
                responseText(blockAnswered(messages, input), input),
              ),
            },
      ],
    };
    const assistantId = uuid(`${seed}:assistant`);
    const assistantMessage: AssistantMessage = {
      id: assistantId,
      type: 'message',
      messageType: 'assistant',
      receivedAt: at(t + 1),
      firstOutputAt: at(t + 2),
      createdAt: at(t + 6),
      updatedAt: at(t + 6),
      blocks: blocksFromStream(events),
      feedback: null,
      feedbackUrl: `/agentic-chat/conversations/${demo.conversationId}/messages/${assistantId}/feedback`,
    };
    messages.push(userMessage, assistantMessage);
  });
  return messages;
}

/** A stream event as it goes over the wire. */
export const serverSentEvent = ({ event, data }: StreamEvent) =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

export type Answers = Map<string, ResponseInput['data'] | null>;

/** The answers a client knows in the session it sent them in: what it sent. */
export const answersSent = (exchanges: Exchange[]): Answers =>
  new Map(
    exchanges.flatMap(({ input }) =>
      input.type === 'responseInput' ? [[input.blockId, input.data]] : [],
    ),
  );

/**
 * The answers a client knows from the stored messages: only which blocks
 * have a response, from the `blockId` of each text response block. Which
 * option was chosen isn't stored yet.
 */
export const answersStored = (messages: Message[]): Answers =>
  new Map(
    messages
      .flatMap((m) => (m.messageType === 'user' ? m.blocks : []))
      .flatMap((b) =>
        b.type === 'textResponseBlock' ? [[b.blockId, null]] : [],
      ),
  );
