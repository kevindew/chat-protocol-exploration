// The blocks API version 2026-12-01 has. Each version has its own union of
// the kinds of data block it supports, so a later version can add kinds
// without changing what an earlier version's clients are sent: the server
// sends them a fallback block in place of a kind their version doesn't have.
import { z } from 'zod';
import { named, md } from '../registry.ts';
import { FallbackBlock, TextBlock } from '../blocks.ts';
import {
  GuardrailTriggeredDataBlock,
  OutOfScopeWarningDataBlock,
  SourcesSummaryDataBlock,
} from '../data-blocks.ts';

export const DataBlocksV20261201 = named(
  'DataBlocksV20261201',
  z
    .discriminatedUnion('dataBlockType', [
      GuardrailTriggeredDataBlock,
      OutOfScopeWarningDataBlock,
      SourcesSummaryDataBlock,
    ])
    .meta({
      description: md`
        The kinds of data block in version 2026-12-01: structured data that a
        client renders as a component, in an assistant message.
        \`dataBlockType\` says which kind it is.
      `,
    }),
);

export const BlocksV20261201 = named(
  'BlocksV20261201',
  z
    .discriminatedUnion('type', [TextBlock, DataBlocksV20261201, FallbackBlock])
    .meta({
      description: md`
        A part of a message, of a \`type\`: text, structured data that a
        client renders as a component, or text in place of a block that
        isn't suitable for the client's version.
      `,
    }),
);
