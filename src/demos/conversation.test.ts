import { describe, expect, it } from 'vitest';
import {
  blocksFromStream,
  responseText,
  type DataBlock,
  type StreamEvent,
} from './conversation.ts';

const blockId = '1c8e4a2f-7b3d-4e9a-8f61-2d5c0b9e7a14';

const delta = (text: string, format?: 'plain' | 'markdown'): StreamEvent => ({
  event: 'textBlockDeltaEvent',
  data: { type: 'textBlockDeltaEvent', blockId, delta: text, format },
});

const started: StreamEvent = {
  event: 'textBlockStartedEvent',
  data: { type: 'textBlockStartedEvent', blockId, format: 'markdown' },
};

describe('blocksFromStream', () => {
  it('adds deltas to the text content, in the format the block started in', () => {
    const [block] = blocksFromStream([
      started,
      delta('It '),
      delta('depends.'),
    ]);

    expect(block).toEqual({
      id: blockId,
      type: 'textBlock',
      content: [
        { type: 'textContent', text: 'It depends.', format: 'markdown' },
      ],
    });
  });

  it('starts a new text content when a delta changes the format', () => {
    const [block] = blocksFromStream([
      started,
      delta('Call '),
      delta('0800 000 0000', 'plain'),
    ]);

    expect(
      block?.type === 'textBlock' && block.content.map((c) => c.format),
    ).toEqual(['markdown', 'plain']);
  });

  it('refuses a streamed data block', () => {
    expect(() =>
      blocksFromStream([
        {
          event: 'dataBlockEndedEvent',
          data: { type: 'dataBlockEndedEvent', blockId },
        },
      ]),
    ).toThrow();
  });
});

describe('responseText', () => {
  const select: DataBlock = {
    id: blockId,
    type: 'dataBlock',
    dataBlockType: 'multipleSelect',
    data: {
      prompt: 'Which of these do you get?',
      options: [
        { id: 'a', label: 'Universal Credit' },
        { id: 'b', label: 'Child Benefit' },
      ],
    },
    fallbackContent: [],
  };

  it('gives the labels of the options chosen', () => {
    expect(
      responseText(select, {
        type: 'responseInput',
        responseInputType: 'multipleSelect',
        blockId,
        data: { optionIds: ['a', 'b'] },
      }),
    ).toBe('Universal Credit, Child Benefit');
  });

  it('refuses an option the block doesn’t have', () => {
    expect(() =>
      responseText(select, {
        type: 'responseInput',
        responseInputType: 'multipleSelect',
        blockId,
        data: { optionIds: ['c'] },
      }),
    ).toThrow();
  });

  it('refuses a response of another kind', () => {
    expect(() =>
      responseText(select, {
        type: 'responseInput',
        responseInputType: 'singleSelect',
        blockId,
        data: { optionId: 'a' },
      }),
    ).toThrow();
  });
});
