import { describe, expect, it } from 'vitest';
import {
  CreateMessageV20261201,
  CreateMessageV20270301,
  MessagesPageV20261201,
  MessagesPageV20270301,
  StreamEventV20261201,
  StreamEventV20270301,
} from '../schemas/index.ts';
import { demos } from './demos.ts';
import { storedMessages } from './conversation.ts';

const schemas = {
  '2026-12-01': {
    input: CreateMessageV20261201,
    event: StreamEventV20261201,
    page: MessagesPageV20261201,
  },
  '2027-03-01': {
    input: CreateMessageV20270301,
    event: StreamEventV20270301,
    page: MessagesPageV20270301,
  },
};

describe.each(demos)('the $title demo', (demo) => {
  const { input, event, page } = schemas[demo.version];

  it('sends requests valid in its version', () => {
    for (const exchange of demo.exchanges) {
      expect(() => input.parse(exchange.input)).not.toThrow();
    }
  });

  it('streams events valid in its version', () => {
    for (const e of demo.exchanges.flatMap((x) => x.events)) {
      expect(() => event.parse(e)).not.toThrow();
    }
  });

  it('stores messages valid in its version', () => {
    const messagesPage = {
      messages: storedMessages(demo),
      earlierMessagesUrl: null,
      laterMessagesUrl: null,
    };

    expect(() => page.parse(messagesPage)).not.toThrow();
  });
});
