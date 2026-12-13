// What every block has, shared by blocks.ts and data-blocks.ts.
import { z } from 'zod';

/**
 * What every block has. Blocks extend it with their `type`, so it isn't
 * named in the document.
 */
export const BlockBase = z.strictObject({
  id: z.uuid().meta({ description: 'Assigned by the server.' }),
});
