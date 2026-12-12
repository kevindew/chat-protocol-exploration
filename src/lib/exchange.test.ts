import { describe, expect, it } from 'vitest';
import {
  messagesExample,
  streamExample,
} from '../test-support/spec-examples.ts';
import { buildExchange } from './exchange.ts';

describe('buildExchange', () => {
  it("builds the messages the API lists from a reply's events", () => {
    const exchange = buildExchange(streamExample('NewConversationReplyStream'));

    expect(exchange.status).toBe('completed');
    expect([exchange.userMessage, exchange.assistantMessage]).toEqual(
      messagesExample('MessagesPage'),
    );
  });

  it('collects components in the order they arrive', () => {
    const exchange = buildExchange(streamExample('ComponentReplyStream'));

    expect(exchange.assistantMessage?.components?.map((c) => c.id)).toEqual([
      'employment-status',
    ]);
  });

  it('marks the exchange failed on an error, keeping the partial reply', () => {
    const exchange = buildExchange(streamExample('FailedReplyStream'));

    expect(exchange.status).toBe('failed');
    expect(exchange.assistantMessage?.content).toBe(
      "Tell your employer you're sick ",
    );
  });
});
