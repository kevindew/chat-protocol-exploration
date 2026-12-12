import { describe, expect, it } from 'vitest';
import { contentKey, parseAccept, parseMediaType } from './media-types.ts';

describe('parseMediaType', () => {
  it('reads the type and its parameters', () => {
    expect(
      parseMediaType('Application/Vnd.Chat+JSON; version="2027-03-01"'),
    ).toEqual({
      type: 'application/vnd.chat+json',
      params: { version: '2027-03-01' },
    });
  });
});

describe('parseAccept', () => {
  it('reads each media type in order', () => {
    expect(
      parseAccept('text/event-stream; version=2027-03-01, */*').map(
        (m) => m.type,
      ),
    ).toEqual(['text/event-stream', '*/*']);
  });
});

describe('contentKey', () => {
  const content = {
    'application/vnd.chat+json; version=2026-12-01': {},
    'application/vnd.chat+json; version=2027-03-01': {},
    'text/event-stream': {},
  };

  it('chooses the entry for the version', () => {
    expect(contentKey(content, 'application/vnd.chat+json', '2027-03-01')).toBe(
      'application/vnd.chat+json; version=2027-03-01',
    );
  });

  it('falls back to the entry without a version, which is for every version', () => {
    expect(contentKey(content, 'text/event-stream', '2027-03-01')).toBe(
      'text/event-stream',
    );
  });

  it('finds nothing for a version without an entry', () => {
    expect(
      contentKey(content, 'application/vnd.chat+json', '2020-01-01'),
    ).toBeUndefined();
  });
});
