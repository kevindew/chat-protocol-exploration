import { describe, expect, it } from 'vitest';
import { applyPatch } from './json-patch.ts';

describe('applyPatch', () => {
  const document = { prompt: 'Which?', options: [{ id: 'a' }] };

  it('adds to the end of an array, and leaves the original alone', () => {
    const patched = applyPatch(document, [
      { op: 'add', path: '/options/-', value: { id: 'b' } },
    ]);

    expect(patched).toEqual({
      prompt: 'Which?',
      options: [{ id: 'a' }, { id: 'b' }],
    });
    expect(document.options).toHaveLength(1);
  });

  it('replaces, removes, moves and copies', () => {
    expect(
      applyPatch(document, [
        { op: 'replace', path: '/prompt', value: 'Which one?' },
        { op: 'copy', from: '/options/0', path: '/options/1' },
        { op: 'remove', path: '/options/0' },
        { op: 'move', from: '/prompt', path: '/question' },
      ]),
    ).toEqual({ options: [{ id: 'a' }], question: 'Which one?' });
  });

  it('fails a test that does not match', () => {
    expect(() =>
      applyPatch(document, [{ op: 'test', path: '/prompt', value: 'No' }]),
    ).toThrow();
  });

  it('fails a move without a from', () => {
    expect(() => applyPatch({ a: 1 }, [{ op: 'move', path: '/b' }])).toThrow();
  });

  it('reads ~1 and ~0 in a path as / and ~', () => {
    expect(applyPatch({}, [{ op: 'add', path: '/a~1b~0c', value: 1 }])).toEqual(
      { 'a/b~c': 1 },
    );
  });
});
