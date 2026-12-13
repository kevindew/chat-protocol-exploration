// What every block has, shared by blocks.ts and data-blocks.ts. It has a
// file of its own because blocks.ts imports DataBlock from data-blocks.ts:
// if data-blocks.ts imported BlockBase from blocks.ts, each would import the
// other, and BlockBase wouldn't be defined yet when data-blocks.ts used it.
import { z } from 'zod';

/**
 * What every block has. Blocks extend it with their `type`, so it isn't
 * named in the document.
 */
export const BlockBase = z.strictObject({
  id: z.uuid().meta({ description: 'Assigned by the server.' }),
});
