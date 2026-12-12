import { describe, expect, it } from 'vitest';
import {
  messagesExample,
  streamExample,
} from '../test-support/spec-examples.ts';
import type {
  AssistantMessage,
  StructuredComponent,
  TextComponent,
} from './api-types.ts';
import { buildExchange } from './exchange.ts';
import {
  presentEvents,
  presentMessage,
  type StoredMessage,
} from './versioned.ts';

describe('presentMessage', () => {
  const withQuestion = messagesExample('MessagesPageWithQuestion');
  const inText = messagesExample('MessagesPageWithUnsupportedQuestion');
  // The messages as the API stores them: the response keeps its words.
  const stored = withQuestion.map((m, i) =>
    'response' in m
      ? {
          ...m,
          inWords: (inText[i] as { components: TextComponent[] }).components[0],
        }
      : m,
  ) as StoredMessage[];

  it('keeps components to read in every version', () => {
    const [, answer] = messagesExample('MessagesPage');

    expect(presentMessage(answer as AssistantMessage, '2026-12-01')).toEqual(
      answer,
    );
  });

  it("gives components the version doesn't have as unsupported, and responses in words", () => {
    expect(stored.map((m) => presentMessage(m, '2026-12-01'))).toEqual(inText);
  });

  it('gives messages as published for a version with every component', () => {
    expect(stored.map((m) => presentMessage(m, '2027-03-01'))).toEqual(
      withQuestion,
    );
  });
});

describe('presentEvents', () => {
  const events = streamExample('QuestionStream');

  it("sends components the version doesn't have as unsupported", () => {
    const presented = presentEvents(events, '2026-12-01');

    expect(presented).toEqual(streamExample('UnsupportedQuestionStream'));
    expect(buildExchange(presented).assistantMessage?.components[1]).toEqual(
      expect.objectContaining({
        type: 'unsupportedComponent',
        component: 'singleSelect',
      }),
    );
  });

  it('keeps component events for components to read', () => {
    const withSources = streamExample('NewConversationStream');

    expect(presentEvents(withSources, '2026-12-01')).toEqual(withSources);
  });

  it('streams only the fallback of an unsupported component', () => {
    const presented = presentEvents(events, '2026-12-01');

    expect(presented.map((e) => e.event)).not.toContain(
      'structuredComponentDelta',
    );
    expect(
      presented
        .filter((e) => e.event === 'unsupportedComponentDelta')
        .map((e) => e.data.fallback),
    ).toEqual(['- Employed', '\n- Self-employed', '\n- Not working']);
  });

  it('sends a whole component the version does not have as unsupported', () => {
    const [, question] = messagesExample('MessagesPageWithQuestion');
    const component = (question as AssistantMessage)
      .components[1] as StructuredComponent;

    expect(
      presentEvents(
        [{ event: 'structuredComponent', data: { component } }],
        '2026-12-01',
      ),
    ).toEqual([
      {
        event: 'unsupportedComponent',
        data: {
          component: expect.objectContaining({ component: 'singleSelect' }),
        },
      },
    ]);
  });

  it('leaves events as they are for a version with every component', () => {
    expect(presentEvents(events, '2027-03-01')).toEqual(events);
  });
});
