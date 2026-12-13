// The schemas that differ in API version 2027-03-01, a speculative version
// exploring input components. Everything else is the same as in
// 2026-12-01, so this version uses its schemas.
import { z } from 'zod';
import { named, md } from '../registry.ts';
import { ResponseInput, TextInput } from '../message-inputs.ts';

export const CreateMessageV20270301 = named(
  'CreateMessageV20270301',
  z.discriminatedUnion('type', [TextInput, ResponseInput]).meta({
    description: md`
      A message from the end user: text they typed, or a response to an
      interactive component.
    `,
  }),
);
