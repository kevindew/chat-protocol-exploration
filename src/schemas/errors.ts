// What the API sends when a request fails.
import { z } from 'zod';
import { named } from './registry.ts';

export const ApiError = named(
  'Error',
  z
    .strictObject({ error: z.string() })
    .meta({ description: 'A request the API could not fulfil.' }),
);

export const ValidationError = named(
  'ValidationError',
  z
    .strictObject({
      error: z.string(),
      details: z
        .strictObject({
          formErrors: z.array(z.string()),
          fieldErrors: z.record(z.string(), z.array(z.string())),
        })
        .meta({
          description:
            'The problems, as `formErrors` for the input as a whole and `fieldErrors` keyed by field name.',
        }),
    })
    .meta({
      description: 'A header, parameter or body that failed validation.',
    }),
);

export const GatewayMessage = named(
  'GatewayMessage',
  z
    .strictObject({ message: z.string() })
    .meta({ description: "API Gateway's default error body." }),
);
