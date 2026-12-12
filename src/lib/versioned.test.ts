import { describe, expect, it } from 'vitest';
import {
  messagesExample,
  streamExample,
} from '../test-support/spec-examples.ts';
import { buildExchange } from './exchange.ts';
import { presentEvents, presentMessage } from './versioned.ts';

describe('presentMessage', () => {
  const withQuestion = messagesExample('MessagesPageWithQuestion');

  it('keeps components to read in every version', () => {
    const [, answer] = messagesExample('MessagesPage');

    expect(presentMessage(answer!, '2026-12-01')).toEqual(answer);
  });

  it("sends components the version doesn't have as unsupported, without responses", () => {
    expect(withQuestion.map((m) => presentMessage(m, '2026-12-01'))).toEqual(
      messagesExample('MessagesPageWithUnsupportedQuestion'),
    );
  });

  it('leaves messages as they are for a version with every component', () => {
    expect(withQuestion.map((m) => presentMessage(m, '2027-03-01'))).toEqual(
      withQuestion,
    );
  });
});

describe('presentEvents', () => {
  const events = streamExample('QuestionReplyStream');

  it("sends components the version doesn't have as unsupported", () => {
    const presented = presentEvents(events, '2026-12-01');

    expect(presented).toEqual(streamExample('UnsupportedQuestionReplyStream'));
    expect(buildExchange(presented).assistantMessage?.components[1]).toEqual(
      expect.objectContaining({
        type: 'unsupportedComponent',
        component: 'singleSelect',
      }),
    );
  });

  it('keeps component events for components to read', () => {
    const withSources = streamExample('NewConversationReplyStream');

    expect(presentEvents(withSources, '2026-12-01')).toEqual(withSources);
  });

  it('drops the response from a received message', () => {
    const [received] = presentEvents(
      streamExample('ResponseReplyStream'),
      '2026-12-01',
    );

    expect(received?.data).not.toHaveProperty('response');
  });

  it('leaves events as they are for a version with every component', () => {
    expect(presentEvents(events, '2027-03-01')).toEqual(events);
  });
});
