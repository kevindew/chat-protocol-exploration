import { describe, expect, it } from 'vitest';
import {
  messagesExample,
  streamExample,
} from '../test-support/spec-examples.ts';
import type { ReplyEvent } from './api-types.ts';
import { buildExchange, replyOrderProblems } from './exchange.ts';

describe('buildExchange', () => {
  it("builds the messages the API lists from a reply's events", () => {
    const exchange = buildExchange(streamExample('NewConversationReplyStream'));

    expect(exchange.status).toBe('completed');
    expect([exchange.userMessage, exchange.assistantMessage]).toEqual(
      messagesExample('MessagesPage'),
    );
  });

  it('keeps components in the order they start', () => {
    const exchange = buildExchange(streamExample('QuestionReplyStream'));

    expect(
      exchange.assistantMessage?.components.map((c) =>
        c.type === 'structuredComponent' ? c.component : c.type,
      ),
    ).toEqual(['textComponent', 'singleSelect']);
  });

  it('starts a new text component for a delta with a new component id', () => {
    const delta = (componentId: string, text: string): ReplyEvent => ({
      event: 'assistantMessage.textDelta',
      data: { messageId: 'm', componentId, delta: text },
    });
    const exchange = buildExchange([
      {
        event: 'assistantMessage.started',
        data: { messageId: 'm', createdAt: '' },
      },
      delta('a', 'One, '),
      delta('a', 'two.'),
      delta('b', 'Three.'),
    ]);

    expect(exchange.assistantMessage?.components).toEqual([
      {
        id: 'a',
        type: 'textComponent',
        content: [{ type: 'markdown', text: 'One, two.' }],
      },
      {
        id: 'b',
        type: 'textComponent',
        content: [{ type: 'markdown', text: 'Three.' }],
      },
    ]);
  });

  it('marks the exchange failed on an error, keeping the partial reply', () => {
    const exchange = buildExchange(streamExample('FailedReplyStream'));

    expect(exchange.status).toBe('failed');
    expect(exchange.assistantMessage?.components).toEqual([
      expect.objectContaining({
        content: [
          { type: 'markdown', text: "Tell your employer you're sick " },
        ],
      }),
    ]);
  });
});

describe('replyOrderProblems', () => {
  it('allows text and components in any order between start and end', () => {
    expect(
      replyOrderProblems([
        'userMessage.received',
        'assistantMessage.started',
        'assistantMessage.component',
        'assistantMessage.textDelta',
        'assistantMessage.completed',
      ]),
    ).toEqual([]);
  });

  it('needs a stream to end with completed or error', () => {
    expect(
      replyOrderProblems(['userMessage.received', 'assistantMessage.started']),
    ).toHaveLength(1);
  });
});
