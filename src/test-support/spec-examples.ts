// The document's examples, as fixtures for tests.
import type { Message, ReplyEvent } from '../lib/api-types.ts';
import { parseEventStream } from '../lib/event-stream.ts';
import { loadSpec } from '../lib/spec.ts';

type Examples = Record<
  string,
  { dataValue?: unknown; serializedValue?: string }
>;

const examples = (loadSpec().components as { examples: Examples }).examples;

export const streamExample = (name: string): ReplyEvent[] =>
  parseEventStream(examples[name]?.serializedValue ?? '').map(
    ({ event, data }) => ({ event, data: JSON.parse(data) }) as ReplyEvent,
  );

export const messagesExample = (name: string): Message[] =>
  (examples[name]?.dataValue as { messages: Message[] }).messages;
