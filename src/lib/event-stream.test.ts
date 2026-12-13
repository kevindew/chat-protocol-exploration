import { describe, expect, it } from 'vitest';
import { parseEventStream } from './event-stream.ts';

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
