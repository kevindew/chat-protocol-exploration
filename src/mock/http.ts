// Responses and request reading for the mock, in the API's error shapes.
import type { ErrorObject } from 'ajv';
import type { ApiVersion, ValidationError } from '../lib/api-types.ts';
import {
  JSON_MEDIA_TYPE,
  parseMediaType,
  withVersion,
} from '../lib/media-types.ts';

export type FieldErrors = Record<string, string[]>;

export function json(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': JSON_MEDIA_TYPE, ...headers },
  });
}

/** Labels a JSON response with the version it's in. */
export const versionHeaders = (version: ApiVersion) => ({
  'Content-Type': withVersion(JSON_MEDIA_TYPE, version),
});

/** The body types the API reads. Plain JSON is in the default version. */
export const BODY_TYPES = ['application/json', JSON_MEDIA_TYPE];

export const error = (status: number, message: string, version?: ApiVersion) =>
  json(status, { error: message }, version ? versionHeaders(version) : {});

export const invalid = (
  fieldErrors: FieldErrors,
  formErrors: string[] = [],
): Response =>
  json(422, {
    error: 'Invalid request',
    details: { formErrors, fieldErrors },
  } satisfies ValidationError);

const fieldName = (instancePath: string) =>
  instancePath.split('/').filter(Boolean).join('.');

/** Turns schema errors into the API's `fieldErrors` and `formErrors`. */
export function toValidationDetails(errors: ErrorObject[]) {
  const fieldErrors: FieldErrors = {};
  const formErrors: string[] = [];
  for (const e of errors) {
    if (e.keyword === 'additionalProperties') {
      formErrors.push(`Unrecognized key: ${e.params.additionalProperty}`);
      continue;
    }
    const field =
      e.keyword === 'required'
        ? fieldName(`${e.instancePath}/${e.params.missingProperty}`)
        : fieldName(e.instancePath);
    const message =
      e.keyword === 'required'
        ? 'is required'
        : e.keyword === 'minLength' && e.params.limit === 1
          ? 'must not be empty'
          : e.message;
    (fieldErrors[field] ??= []).push(`${field} ${message}`);
  }
  return { fieldErrors, formErrors };
}

/**
 * Reads a JSON body. A missing body is `undefined`, which the caller can
 * accept or reject.
 */
export async function readJsonBody(
  request: Request,
  version: ApiVersion,
): Promise<{ body: unknown } | { response: Response }> {
  const text = await request.text();
  if (text.trim() === '') return { body: undefined };
  const { type } = parseMediaType(request.headers.get('content-type') ?? '');
  if (!BODY_TYPES.includes(type)) {
    return {
      response: error(
        415,
        `Content-Type must be ${BODY_TYPES.join(' or ')}`,
        version,
      ),
    };
  }
  try {
    return { body: JSON.parse(text) };
  } catch {
    return { response: error(422, 'Request body must be valid JSON') };
  }
}
