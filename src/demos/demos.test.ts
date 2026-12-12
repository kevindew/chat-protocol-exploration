// Checks every demo against the OpenAPI document, in its own version and
// in the versions before it, as the API would present it to an app that
// lags behind.
import { describe, expect, it } from 'vitest';
import type { ApiVersion } from '../lib/api-types.ts';
import { streamOrderProblems } from '../lib/exchange.ts';
import {
  JSON_MEDIA_TYPE,
  STREAM_MEDIA_TYPE,
  withVersion,
} from '../lib/media-types.ts';
import { loadSpec } from '../lib/spec.ts';
import { createSpecValidator, describeErrors } from '../lib/spec-validator.ts';
import { presentEvents, presentMessage } from '../lib/versioned.ts';
import { apiVersions, lookup } from '../lib/versions.ts';
import { demos } from './demos.ts';

const spec = loadSpec();
const { validate, validateStreamEvent } = createSpecValidator(spec);
const messages = '/v1/conversations/{conversationId}/messages';
const ref = (pointer: string) =>
  (lookup(spec, pointer) as { $ref: string }).$ref;
const escape = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');

/** The schemas a version's stream events and messages page are checked with. */
function schemasFor(version: ApiVersion) {
  const operation = `#/paths/${escape(messages)}`;
  const stream = ref(
    `${operation}/post/responses/200/content/${escape(withVersion(STREAM_MEDIA_TYPE, version))}`,
  );
  const page = ref(
    `${operation}/get/responses/200/content/${escape(withVersion(JSON_MEDIA_TYPE, version))}`,
  );
  return {
    event: ref(`${stream}/itemSchema`).slice(1),
    page: ref(`${page}/schema`).slice(1),
  };
}

const versions = apiVersions(spec).map((v) => v.version as ApiVersion);

describe.each(demos)('the $slug demo', (demo) => {
  const shownIn = versions.filter((v) => v <= demo.version);

  it('needs no more than its version', () => {
    expect(versions).toContain(demo.version);
  });

  it.each(shownIn)('streams valid events in %s', (version) => {
    const { event: itemSchema } = schemasFor(version);
    for (const turn of demo.turns) {
      const events = presentEvents(turn.events, version);
      expect(streamOrderProblems(events)).toEqual([]);
      for (const event of events) {
        const errors = validateStreamEvent(
          { event: event.event, data: JSON.stringify(event.data) },
          itemSchema,
        );
        expect(describeErrors(errors), event.event).toBe('');
      }
    }
  });

  it.each(shownIn)('stores valid messages in %s', (version) => {
    const { page } = schemasFor(version);
    const body = {
      messages: demo.messages.map((m) => presentMessage(m, version)),
      earlierMessagesUrl: null,
      laterMessagesUrl: null,
    };
    expect(describeErrors(validate(page, body))).toBe('');
  });

  it('uses something the version before its own doesn’t have', () => {
    if (demo.version === versions[0]) return;
    const earlier = versions[versions.indexOf(demo.version) - 1]!;
    const { event: itemSchema } = schemasFor(earlier);
    const failures = demo.turns
      .flatMap((t) => t.events)
      .filter(
        (event) =>
          validateStreamEvent(
            { event: event.event, data: JSON.stringify(event.data) },
            itemSchema,
          ).length > 0,
      );
    expect(failures.length).toBeGreaterThan(0);
  });
});
