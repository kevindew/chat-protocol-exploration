// Media types, which carry the API's version, and choosing the entry in an
// OpenAPI `content` map that a media type matches.
//
// A versioned entry, such as `application/vnd.chat+json; version=2027-03-01`,
// is for that version. An entry without a version is the same in every
// version, so it matches whatever version is asked for.

export const JSON_MEDIA_TYPE = 'application/vnd.chat+json';
export const STREAM_MEDIA_TYPE = 'text/event-stream';

export type MediaType = { type: string; params: Record<string, string> };

export function parseMediaType(value: string): MediaType {
  const [type = '', ...params] = value.split(';').map((part) => part.trim());
  return {
    type: type.toLowerCase(),
    params: Object.fromEntries(
      params
        .map((param) => param.split('='))
        .filter(([name, v]) => name && v !== undefined)
        .map(([name, v]) => [
          name!.trim().toLowerCase(),
          v!.trim().replace(/^"(.*)"$/, '$1'),
        ]),
    ),
  };
}

/** The media types in an `Accept` header, in the order given. */
export const parseAccept = (value: string) =>
  value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map(parseMediaType);

export const withVersion = (type: string, version: string) =>
  `${type}; version=${version}`;

/**
 * The key in a `content` map for a media type and version: the entry for
 * that version, or else the one without a version.
 */
export function contentKey(
  content: Record<string, unknown>,
  type: string,
  version: string,
): string | undefined {
  const keys = Object.keys(content).map((key) => ({
    key,
    ...parseMediaType(key),
  }));
  const ofType = keys.filter((k) => k.type === type);
  return (
    ofType.find((k) => k.params.version === version) ??
    ofType.find((k) => k.params.version === undefined)
  )?.key;
}
