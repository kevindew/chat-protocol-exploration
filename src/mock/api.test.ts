import { describe, expect, it } from 'vitest';
import type { ApiVersion, StreamEvent } from '../lib/api-types.ts';
import { textContent } from '../lib/api-types.ts';
import { parseEventStream } from '../lib/event-stream.ts';
import { streamOrderProblems } from '../lib/exchange.ts';
import { loadSpec } from '../lib/spec.ts';
import { createSpecValidator, describeErrors } from '../lib/spec-validator.ts';
import {
  contentKey,
  JSON_MEDIA_TYPE,
  parseMediaType,
  STREAM_MEDIA_TYPE,
  withVersion,
} from '../lib/media-types.ts';
import { lookup } from '../lib/versions.ts';
import { createMockApi } from './api.ts';

const spec = loadSpec();
const END_USER = '5b6e1d2c-9f4a-4c7b-8e3d-2a1f0c9b7e56';

type Ref = { $ref: string };
const resolve = <T>(doc: unknown, node: unknown): T =>
  typeof (node as Ref).$ref === 'string'
    ? resolve<T>(doc, lookup(doc, (node as Ref).$ref))
    : (node as T);
const escape = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');

/**
 * A client of the mock that checks every response against the document. It
 * asks for a version by media type, or sends plain JSON without one.
 */
function client(
  version?: ApiVersion,
  options = {},
  handle = createMockApi(spec, { delayMs: 0, ...options }),
) {
  const versioned = spec;
  const { validate, validateStreamEvent } = createSpecValidator(spec);

  const checkResponse = async (
    template: string,
    method: string,
    response: Response,
  ) => {
    const operation = (
      versioned.paths as Record<string, Record<string, { responses: object }>>
    )[template]?.[method.toLowerCase()];
    const documented = (operation?.responses as Record<string, unknown>)[
      String(response.status)
    ];
    expect(
      documented,
      `${method} ${template} ${response.status}`,
    ).toBeDefined();
    const contentType = response.headers.get('content-type') ?? '';
    const text = await response.text();
    if (!contentType) return { text };

    const { content } = resolve<{ content: Record<string, unknown> }>(
      versioned,
      documented,
    );
    const { type, params } = parseMediaType(contentType);
    if (version && response.ok) {
      expect(params.version, 'the version the response is in').toBe(version);
    }
    const key = contentKey(content, type, params.version ?? '');
    expect(key, `${contentType} for ${method} ${template}`).toBeDefined();
    if (type === STREAM_MEDIA_TYPE) {
      const { itemSchema } = resolve<{ itemSchema: Ref }>(
        versioned,
        content[key!],
      );
      const events = parseEventStream(text);
      for (const event of events) {
        const errors = validateStreamEvent(event, itemSchema.$ref.slice(1));
        expect(errors, describeErrors(errors)).toEqual([]);
      }
      const parsed = events.map(
        (e) => ({ event: e.event, data: JSON.parse(e.data) }) as StreamEvent,
      );
      expect(streamOrderProblems(parsed)).toEqual([]);
      return { text, events: parsed };
    }
    const body = JSON.parse(text);
    const pointer =
      typeof (documented as Ref).$ref === 'string'
        ? (documented as Ref).$ref.slice(1)
        : `/paths/${escape(template)}/${method.toLowerCase()}/responses/${response.status}`;
    const mediaType = resolve<{ schema: Ref | object }>(
      versioned,
      content[key!],
    );
    const schemaPointer =
      '$ref' in mediaType.schema
        ? (mediaType.schema as Ref).$ref.slice(1)
        : `${pointer}/content/${escape(key!)}/schema`;
    expect(
      validate(schemaPointer, body),
      describeErrors(validate(schemaPointer, body)),
    ).toEqual([]);
    return { text, body };
  };

  return async (
    method: string,
    path: string,
    template: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const response = await handle(
      new Request(`http://mock${path}`, {
        method,
        headers: {
          authorization: 'Bearer token',
          'end-user-id': END_USER,
          ...(version && {
            accept: [JSON_MEDIA_TYPE, STREAM_MEDIA_TYPE]
              .map((type) => withVersion(type, version))
              .join(', '),
          }),
          ...(body !== undefined && {
            'content-type': version
              ? withVersion(JSON_MEDIA_TYPE, version)
              : 'application/json',
          }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
    const checked = await checkResponse(template, method, response.clone());
    return { response, ...checked };
  };
}

const CONVERSATIONS = '/conversations';
const CONVERSATION = '/conversations/{conversationId}';
const MESSAGES = '/conversations/{conversationId}/messages';
const FEEDBACK =
  '/conversations/{conversationId}/messages/{messageId}/feedback';

const text = (value: string) => ({
  content: [textContent(value, 'plain')],
});

async function startConversation(
  call: ReturnType<typeof client>,
  content: string,
) {
  const { events } = await call('POST', CONVERSATIONS, CONVERSATIONS, {
    message: text(content),
  });
  const metadata = events?.find((e) => e.event === 'metadata');
  return metadata?.event === 'metadata'
    ? metadata.data.data.conversationId
    : '';
}

type Listed = {
  messageType: string;
  components: {
    id: string;
    type: string;
    component?: string;
    content?: { content: string }[];
  }[];
  responses?: { componentId: string; data: unknown }[];
};

const lastAssistantId = (events: StreamEvent[] = []) => {
  const started = events.find((e) => e.event === 'invokeStarted');
  return started?.event === 'invokeStarted' ? started.data.messageId : '';
};

const componentNamed = (message: Listed, name: string) =>
  message.components.find((c) => c.component === name);

const answer = (componentId: string, optionId = 'employed') => ({
  response: {
    type: 'componentResponse',
    component: 'singleSelect',
    componentId,
    data: { optionId },
  },
});

describe('the mock API', () => {
  it.each(['2026-12-01', '2027-03-01'] as const)(
    'answers a whole conversation as the document describes, in %s',
    async (version) => {
      const call = client(version);
      const id = await startConversation(call, 'Can I get Statutory Sick Pay?');
      const path = `${CONVERSATIONS}/${id}`;

      const { body: page } = await call('GET', `${path}/messages`, MESSAGES);
      const question: Listed = page.messages[1];
      const message =
        version === '2027-03-01'
          ? answer(componentNamed(question, 'singleSelect')!.id)
          : text('Employed');
      const { events } = await call(
        'POST',
        `${path}/messages`,
        MESSAGES,
        message,
      );
      await call(
        'POST',
        `${path}/messages/${lastAssistantId(events)}/feedback`,
        FEEDBACK,
        { reaction: 'positive' },
      );

      const latest = await call(
        'GET',
        `${CONVERSATIONS}/latest`,
        '/conversations/latest',
      );
      expect(latest.response.headers.get('location')).toBe(path);
      await call('GET', path, CONVERSATION);
      const { body: final } = await call('GET', `${path}/messages`, MESSAGES);
      const last: Listed = final.messages.at(-1);
      expect(last.components[0]?.content?.[0]?.content).toMatch(
        /As an employee/,
      );
    },
  );

  it.each(['2026-12-01', '2027-03-01'] as const)(
    'shows components to read, such as sources, in %s',
    async (version) => {
      const call = client(version);
      const id = await startConversation(
        call,
        'Tell me about Statutory Sick Pay',
      );

      const { body } = await call(
        'GET',
        `${CONVERSATIONS}/${id}/messages`,
        MESSAGES,
      );

      expect(componentNamed(body.messages[1], 'sources')).toEqual(
        expect.objectContaining({ type: 'structuredComponent' }),
      );
    },
  );

  it("sends a component the version doesn't have as unsupported", async () => {
    const call = client('2026-12-01');
    const id = await startConversation(call, 'Can I get Statutory Sick Pay?');

    const { body } = await call(
      'GET',
      `${CONVERSATIONS}/${id}/messages`,
      MESSAGES,
    );
    const unsupported = componentNamed(body.messages[1], 'singleSelect');

    expect(unsupported?.type).toBe('unsupportedComponent');
    expect(unsupported).toHaveProperty('fallback');
  });

  it('records a response on the message, and allows answering again', async () => {
    const call = client('2027-03-01');
    const id = await startConversation(call, 'Can I get Statutory Sick Pay?');
    const path = `${CONVERSATIONS}/${id}/messages`;
    const { body } = await call('GET', path, MESSAGES);
    const componentId = componentNamed(body.messages[1], 'singleSelect')!.id;

    await call('POST', path, MESSAGES, answer(componentId));
    const { body: after } = await call('GET', path, MESSAGES);
    const question: Listed = after.messages[1];

    expect(question.components).toEqual(body.messages[1].components);
    expect(question.responses).toEqual([
      expect.objectContaining({ componentId, data: { optionId: 'employed' } }),
    ]);
    expect(after.messages[2].response).toEqual(answer(componentId).response);
    expect(after.messages[2]).not.toHaveProperty('components');
  });

  it('gives a response in words to a version without responses', async () => {
    const mock = createMockApi(spec, { delayMs: 0 });
    const call = client('2027-03-01', {}, mock);
    const id = await startConversation(call, 'Can I get Statutory Sick Pay?');
    const path = `${CONVERSATIONS}/${id}/messages`;
    const { body } = await call('GET', path, MESSAGES);
    const componentId = componentNamed(body.messages[1], 'singleSelect')!.id;
    await call('POST', path, MESSAGES, answer(componentId));

    const { body: earlier } = await client('2026-12-01', {}, mock)(
      'GET',
      path,
      MESSAGES,
    );
    const response: Listed = earlier.messages[2];

    expect(response).not.toHaveProperty('response');
    expect(response.components[0]?.content?.[0]?.content).toBe('Employed');
  });

  it('refuses a response from a version without them', async () => {
    const call = client('2026-12-01');
    const id = await startConversation(call, 'hello');

    const { response } = await call(
      'POST',
      `${CONVERSATIONS}/${id}/messages`,
      MESSAGES,
      answer(id),
    );

    expect(response.status).toBe(422);
  });

  it('refuses a response to a component that is only for reading', async () => {
    const call = client('2027-03-01');
    const id = await startConversation(call, 'How do I claim sick pay?');
    const path = `${CONVERSATIONS}/${id}/messages`;
    const { body } = await call('GET', path, MESSAGES);

    const { response } = await call(
      'POST',
      path,
      MESSAGES,
      answer(componentNamed(body.messages[1], 'callout')!.id),
    );

    expect(response.status).toBe(422);
  });

  it('refuses a response to a component no longer on the latest message', async () => {
    const call = client('2027-03-01');
    const id = await startConversation(call, 'Can I get Statutory Sick Pay?');
    const path = `${CONVERSATIONS}/${id}/messages`;
    const { body } = await call('GET', path, MESSAGES);
    await call('POST', path, MESSAGES, text('hello'));

    const { response } = await call(
      'POST',
      path,
      MESSAGES,
      answer(componentNamed(body.messages[1], 'singleSelect')!.id),
    );

    expect(response.status).toBe(409);
  });

  it('refuses a message while the agent is working on one', async () => {
    const call = client('2026-12-01', { delayMs: 5 });
    const id = await startConversation(call, 'hello');
    const path = `${CONVERSATIONS}/${id}/messages`;

    const first = call('POST', path, MESSAGES, text('hello'));
    const { response } = await call('POST', path, MESSAGES, text('again'));
    await first;

    expect(response.status).toBe(409);
  });

  it('stores nothing from an invocation that fails', async () => {
    const call = client('2026-12-01');
    const id = await startConversation(call, 'Show me a failure');

    const { body } = await call(
      'GET',
      `${CONVERSATIONS}/${id}/messages`,
      MESSAGES,
    );

    expect(body.messages).toEqual([]);
  });

  it('pages through messages, latest first', async () => {
    const call = client('2026-12-01', { pageSize: 2 });
    const id = await startConversation(call, 'hello');
    await call(
      'POST',
      `${CONVERSATIONS}/${id}/messages`,
      MESSAGES,
      text('again'),
    );

    const { body: latest } = await call(
      'GET',
      `${CONVERSATIONS}/${id}/messages`,
      MESSAGES,
    );
    const { body: earlier } = await call(
      'GET',
      latest.earlierMessagesUrl,
      MESSAGES,
    );

    expect(latest.messages[0].components[0].content[0].content).toBe('again');
    expect(earlier.messages[0].components[0].content[0].content).toBe('hello');
    expect(earlier.earlierMessagesUrl).toBeNull();
    expect(earlier.laterMessagesUrl).not.toBeNull();
  });

  it('uses the default version for plain JSON, and says so', async () => {
    const { response } = await client()(
      'POST',
      CONVERSATIONS,
      CONVERSATIONS,
      {},
    );

    expect(response.headers.get('content-type')).toBe(
      withVersion(JSON_MEDIA_TYPE, '2026-12-01'),
    );
  });

  it('takes the version from the body when Accept has none', async () => {
    const { response } = await client()(
      'POST',
      CONVERSATIONS,
      CONVERSATIONS,
      { message: text('hello') },
      { 'content-type': withVersion(JSON_MEDIA_TYPE, '2027-03-01') },
    );

    expect(response.headers.get('content-type')).toBe(
      withVersion(STREAM_MEDIA_TYPE, '2027-03-01'),
    );
    await response.text();
  });

  it.each([
    ['Accept', { accept: withVersion(JSON_MEDIA_TYPE, '2020-01-01') }, 406],
    [
      'Content-Type',
      { 'content-type': withVersion(JSON_MEDIA_TYPE, '2020-01-01') },
      415,
    ],
    [
      'Accept and Content-Type together',
      {
        accept: withVersion(JSON_MEDIA_TYPE, '2027-03-01'),
        'content-type': withVersion(JSON_MEDIA_TYPE, '2026-12-01'),
      },
      406,
    ],
  ])(
    'refuses a version it does not support, in %s',
    async (_, headers, status) => {
      const { response } = await client()(
        'POST',
        CONVERSATIONS,
        CONVERSATIONS,
        {},
        headers,
      );

      expect(response.status).toBe(status);
    },
  );

  it('refuses a request without an access token', async () => {
    const { response } = await client()(
      'GET',
      `${CONVERSATIONS}/latest`,
      '/conversations/latest',
      undefined,
      {
        authorization: '',
      },
    );

    expect(response.status).toBe(401);
  });
});
