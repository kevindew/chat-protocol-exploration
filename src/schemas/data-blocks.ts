// The kinds of data block, each extending DataBlock. Which of them a
// message can have depends on the API version: see v20261201/schemas.ts.
import { z } from 'zod';
import { named } from './registry.ts';
import { DataBlock } from './blocks.ts';

export const GuardrailTriggeredDataBlock = named(
  'GuardrailTriggeredDataBlock',
  DataBlock.extend({
    dataBlockType: z.literal('guardrailTriggered'),
    data: z.strictObject({}),
  }).meta({ description: 'Shows that a guardrail was triggered.' }),
);

export const OutOfScopeWarningDataBlock = named(
  'OutOfScopeWarningDataBlock',
  DataBlock.extend({
    dataBlockType: z.literal('outOfScopeWarning'),
    data: z.strictObject({}),
  }).meta({
    description:
      "Warns that the end user's question is outside what the assistant covers.",
  }),
);

export const SourcesSummaryDataBlock = named(
  'SourcesSummaryDataBlock',
  DataBlock.extend({
    dataBlockType: z.literal('sourcesSummary'),
    data: z.strictObject({
      sources: z
        .array(z.strictObject({ url: z.url(), title: z.string() }))
        .min(1),
    }),
  }).meta({ description: 'The sources the message is based on.' }),
);
