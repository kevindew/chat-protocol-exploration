// The API's media types, which carry its version, such as
// `application/vnd.agentic-chat+json; version=2026-12-01`.

export const JSON_MEDIA_TYPE = 'application/vnd.agentic-chat+json';
export const STREAM_MEDIA_TYPE = 'text/event-stream';

export const withVersion = (type: string, version: string) =>
  `${type}; version=${version}`;
