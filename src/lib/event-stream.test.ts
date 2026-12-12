import { describe, expect, it } from 'vitest';
import {
  createEventStreamParser,
  formatServerSentEvent,
  parseEventStream,
} from './event-stream.ts';

describe('parseEventStream', () => {
  it('joins data lines and ignores comments and unknown fields', () => {
    const text = [
      ': a comment',
      'event: greeting',
      'data: one',
      'data: two',
      'unknown: ignored',
      'retry: 5',
      '',
      'data: {"a":1}',
      '',
      '',
    ].join('\n');

    expect(parseEventStream(text)).toEqual([
      { event: 'greeting', data: 'one\ntwo', retry: 5 },
      { data: '{"a":1}' },
    ]);
  });

  it('drops an event that has no data', () => {
    expect(parseEventStream('event: empty\n\n')).toEqual([]);
  });

  it('drops a final event without its closing blank line', () => {
    expect(parseEventStream('data: whole\n\ndata: cut off')).toEqual([
      { data: 'whole' },
    ]);
  });
});

describe('createEventStreamParser', () => {
  it('completes an event split across chunks', () => {
    const parser = createEventStreamParser();

    expect(parser.push('event: a\r\nda')).toEqual([]);
    expect(parser.push('ta: x\r\n\r\n')).toEqual([{ event: 'a', data: 'x' }]);
  });
});

describe('formatServerSentEvent', () => {
  it('writes text the parser reads back as the same event', () => {
    const event = { event: 'note', data: 'line one\nline two' };

    expect(parseEventStream(formatServerSentEvent(event))).toEqual([event]);
  });
});
