// The end user's reaction to an assistant message.
import { z } from 'zod';
import { named } from './registry.ts';

export const Reaction = named('Reaction', z.enum(['positive', 'negative']));

export const CreateFeedback = named(
  'CreateFeedback',
  z.strictObject({ reaction: Reaction }),
);

export const Feedback = named(
  'Feedback',
  z
    .strictObject({ reaction: Reaction, createdAt: z.iso.datetime() })
    .meta({ description: "The end user's reaction to an assistant message." }),
);
