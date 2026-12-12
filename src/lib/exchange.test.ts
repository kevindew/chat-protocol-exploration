import { describe, expect, it } from 'vitest';
import {
  messagesExample,
  streamExample,
} from '../test-support/spec-examples.ts';
import type { AssistantMessage, StreamEvent } from './api-types.ts';
import { buildExchange, streamOrderProblems } from './exchange.ts';

const started: StreamEvent = {
  event: 'invokeStarted',
  data: { messageId: 'm', receivedAt: '' },
};
const succeeded: StreamEvent = {
  event: 'invokeSucceeded',
  data: { messageId: 'm', feedbackUrl: '', firstOutputAt: '', createdAt: '' },
};

describe('buildExchange', () => {
  it('builds the assistant message the API lists from its events', () => {
    const exchange = buildExchange(streamExample('NewConversationStream'));

    expect(exchange.status).toBe('succeeded');
    expect(exchange.conversationId).toBeDefined();
    expect(exchange.assistantMessage).toEqual(
      messagesExample('MessagesPage')[1],
    );
  });

  it('builds a streamed structured component from patches and fallback deltas', () => {
    const exchange = buildExchange(streamExample('QuestionStream'));

    const [, listed] = messagesExample('MessagesPageWithQuestion');

    expect(exchange.assistantMessage?.components).toEqual(
      (listed as AssistantMessage).components,
    );
  });

  it('takes a whole component in one event', () => {
    const exchange = buildExchange(streamExample('ResponseStream'));

    expect(exchange.assistantMessage).toEqual(
      messagesExample('MessagesPageWithQuestion')[3],
    );
  });

  it('keeps components in the order they start, even when they overlap', () => {
    const exchange = buildExchange([
      started,
      {
        event: 'textComponentStarted',
        data: { componentId: 'a', contentType: 'markdown' },
      },
      {
        event: 'structuredComponentStarted',
        data: { componentId: 'b', component: 'sources', data: { sources: [] } },
      },
      {
        event: 'textComponentDelta',
        data: { componentId: 'a', delta: 'One.' },
      },
      {
        event: 'structuredComponentSnapshot',
        data: {
          componentId: 'b',
          data: { sources: [{ title: 'T', url: 'u' }] },
        },
      },
      {
        event: 'structuredComponentDelta',
        data: { componentId: 'b', fallback: 'Sources' },
      },
      { event: 'textComponentEnded', data: { componentId: 'a' } },
      { event: 'structuredComponentEnded', data: { componentId: 'b' } },
      succeeded,
    ]);

    expect(exchange.assistantMessage?.components).toEqual([
      {
        id: 'a',
        type: 'textComponent',
        content: [{ type: 'markdown', text: 'One.' }],
      },
      {
        id: 'b',
        type: 'structuredComponent',
        component: 'sources',
        data: { sources: [{ title: 'T', url: 'u' }] },
        fallback: [{ type: 'markdown', text: 'Sources' }],
      },
    ]);
  });

  it('starts a new text content when a delta changes the content type', () => {
    const exchange = buildExchange([
      started,
      {
        event: 'textComponentStarted',
        data: { componentId: 'a', contentType: 'markdown' },
      },
      {
        event: 'textComponentDelta',
        data: { componentId: 'a', delta: 'One, ' },
      },
      {
        event: 'textComponentDelta',
        data: { componentId: 'a', delta: 'two.' },
      },
      // A kind of text the document doesn't stream yet.
      {
        event: 'textComponentDelta',
        data: { componentId: 'a', delta: 'Three.', contentType: 'plain' },
      } as unknown as StreamEvent,
    ]);

    expect(exchange.assistantMessage?.components[0]).toEqual({
      id: 'a',
      type: 'textComponent',
      content: [
        { type: 'markdown', text: 'One, two.' },
        { type: 'plain', text: 'Three.' },
      ],
    });
  });

  it('tracks activities, and clears one set to null', () => {
    const events = streamExample('NewConversationStream');
    const searching = events.findIndex((e) => e.event === 'activityDelta');

    expect(
      Object.values(buildExchange(events.slice(0, searching + 1)).activities),
    ).toEqual([{ type: 'status', data: { text: 'Reading 2 pages' } }]);
    expect(buildExchange(events).activities).toEqual({});
  });

  it('marks the exchange failed, keeping the partial message to show', () => {
    const exchange = buildExchange(streamExample('FailedStream'));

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

describe('streamOrderProblems', () => {
  it('finds nothing wrong with the examples', () => {
    for (const name of [
      'NewConversationStream',
      'QuestionStream',
      'FailedStream',
    ]) {
      expect(streamOrderProblems(streamExample(name))).toEqual([]);
    }
  });

  it('needs a stream to end with invokeSucceeded or invokeFailed', () => {
    expect(streamOrderProblems([started])).toHaveLength(1);
  });

  it('needs a component to be open for its deltas, and ended before success', () => {
    expect(
      streamOrderProblems([
        started,
        { event: 'textComponentDelta', data: { componentId: 'a', delta: 'x' } },
        {
          event: 'textComponentStarted',
          data: { componentId: 'b', contentType: 'markdown' },
        },
        succeeded,
      ]),
    ).toEqual([
      "textComponentDelta for component a, which isn't open",
      'components never ended: b',
    ]);
  });
});
