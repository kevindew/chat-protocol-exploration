import { describe, expect, it } from 'vitest';
import {
  messagesExample,
  streamExample,
} from '../test-support/spec-examples.ts';
import { buildExchange } from './exchange.ts';
import { presentEvents, presentMessage } from './versioned.ts';

describe('presentMessage', () => {
  const withComponents = messagesExample('MessagesPageWithComponent');

  it('keeps components to read in every version', () => {
    const [, answer] = messagesExample('MessagesPage');

    expect(presentMessage(answer!, '2026-12-01')).toEqual(answer);
  });

  it('writes interactive components out as text for a version without them', () => {
    expect(withComponents.map((m) => presentMessage(m, '2026-12-01'))).toEqual(
      messagesExample('MessagesPageWithComponentAsText'),
    );
  });

  it('leaves messages as they are for a version with interactive components', () => {
    expect(withComponents.map((m) => presentMessage(m, '2027-03-01'))).toEqual(
      withComponents,
    );
  });
});

describe('presentEvents', () => {
  const events = streamExample('ComponentReplyStream');

  it('keeps component events for components to read', () => {
    const withSources = streamExample('NewConversationReplyStream');

    expect(presentEvents(withSources, '2026-12-01')).toEqual(withSources);
  });

  it('turns interactive components into a closing delta for a version without them', () => {
    const presented = presentEvents(events, '2026-12-01');

    expect(presented.map((e) => e.event)).not.toContain(
      'assistant_message.component',
    );
    expect(buildExchange(presented)).toEqual(
      buildExchange(streamExample('ComponentAsTextReplyStream')),
    );
  });

  it('drops the component response from a received message', () => {
    const [received] = presentEvents(
      streamExample('ComponentResponseReplyStream'),
      '2026-12-01',
    );

    expect(received?.data).not.toHaveProperty('componentResponse');
  });

  it('leaves events as they are for a version with interactive components', () => {
    expect(presentEvents(events, '2027-03-01')).toEqual(events);
  });
});
