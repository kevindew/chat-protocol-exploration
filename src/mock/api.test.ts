import { describe, expect, it } from 'vitest';
import type { ApiVersion, ReplyEvent } from '../lib/api-types.ts';
import { parseEventStream } from '../lib/event-stream.ts';
import { replyOrderProblems } from '../lib/exchange.ts';
import { loadSpec } from '../lib/spec.ts';
import { createSpecValidator, describeErrors } from '../lib/spec-validator.ts';
import { lookup, specForVersion } from '../lib/versions.ts';
import { createMockApi } from './api.ts';

const spec = loadSpec();
const END_USER = '5b6e1d2c-9f4a-4c7b-8e3d-2a1f0c9b7e56';

type Ref = { $ref: string };
const resolve = <T>(doc: unknown, node: unknown): T =>
  typeof (node as Ref).$ref === 'string'
    ? resolve<T>(doc, lookup(doc, (node as Ref).$ref))
    : (node as T);
const escape = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');

/** A client of the mock that checks every response against the document. */
function client(version?: ApiVersion, options = {}) {
  const handle = createMockApi(spec, { delayMs: 0, ...options });
  const versioned = specForVersion(spec, version ?? '2026-12-01');
  const { validate, validateReplyEvent } = createSpecValidator(versioned);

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
    const type = response.headers.get('content-type')?.split(';')[0] ?? '';
    const text = await response.text();
    if (!type) return { text };

    const { content } = resolve<{ content: Record<string, unknown> }>(
      versioned,
      documented,
    );
    expect(Object.keys(content)).toContain(type);
    if (type === 'text/event-stream') {
      const events = parseEventStream(text);
      for (const event of events) {
        expect(
          validateReplyEvent(event),
          describeErrors(validateReplyEvent(event)),
        ).toEqual([]);
      }
      expect(replyOrderProblems(events.map((e) => e.event ?? ''))).toEqual([]);
      return {
        text,
        events: events.map(
          (e) => ({ event: e.event, data: JSON.parse(e.data) }) as ReplyEvent,
        ),
      };
    }
    const body = JSON.parse(text);
    const pointer =
      typeof (documented as Ref).$ref === 'string'
        ? (documented as Ref).$ref.slice(1)
        : `/paths/${escape(template)}/${method.toLowerCase()}/responses/${response.status}`;
    const mediaType = resolve<{ schema: Ref | object }>(
      versioned,
      content[type],
    );
    const schemaPointer =
      '$ref' in mediaType.schema
        ? (mediaType.schema as Ref).$ref.slice(1)
        : `${pointer}/content/${escape(type)}/schema`;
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
          ...(version && { 'chat-api-version': version }),
          ...(body !== undefined && { 'content-type': 'application/json' }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
    const checked = await checkResponse(template, method, response.clone());
    return { response, ...checked };
  };
}

const CONVERSATIONS = '/v1/conversations';
const CONVERSATION = '/v1/conversations/{conversationId}';
const MESSAGES = '/v1/conversations/{conversationId}/messages';
const FEEDBACK =
  '/v1/conversations/{conversationId}/messages/{messageId}/feedback';

async function startConversation(
  call: ReturnType<typeof client>,
  content: string,
) {
  const { events } = await call('POST', CONVERSATIONS, CONVERSATIONS, {
    message: { content },
  });
  const created = events?.find((e) => e.event === 'conversation.created');
  return created?.event === 'conversation.created'
    ? created.data.conversationId
    : '';
}

const lastAssistantId = (events: ReplyEvent[] = []) => {
  const started = events.find((e) => e.event === 'assistant_message.started');
  return started?.event === 'assistant_message.started'
    ? started.data.messageId
    : '';
};

describe('the mock API', () => {
  it.each(['2026-12-01', '2027-03-01'] as const)(
    'answers a whole conversation as the document describes, in %s',
    async (version) => {
      const call = client(version);
      const id = await startConversation(call, 'Can I get Statutory Sick Pay?');
      const path = `${CONVERSATIONS}/${id}`;

      const { body: page } = await call('GET', `${path}/messages`, MESSAGES);
      const question = page.messages[1];
      const reply =
        version === '2027-03-01'
          ? {
              type: 'component_response',
              messageId: question.id,
              componentId: 'employment-status',
              response: { type: 'single_select', optionId: 'employed' },
            }
          : { content: 'Employed' };
      const { events } = await call(
        'POST',
        `${path}/messages`,
        MESSAGES,
        reply,
      );
      await call(
        'POST',
        `${path}/messages/${lastAssistantId(events)}/feedback`,
        FEEDBACK,
        {
          reaction: 'positive',
        },
      );

      const latest = await call(
        'GET',
        `${CONVERSATIONS}/latest`,
        '/v1/conversations/latest',
      );
      expect(latest.response.headers.get('location')).toBe(path);
      await call('GET', path, CONVERSATION);
      const { body: final } = await call('GET', `${path}/messages`, MESSAGES);
      expect(final.messages.at(-1).content).toMatch(/As an employee/);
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

      expect(body.messages[1].components).toEqual([
        expect.objectContaining({ type: 'sources' }),
      ]);
    },
  );

  it('refuses a response to a component that is only for reading', async () => {
    const call = client('2027-03-01');
    const id = await startConversation(call, 'How do I claim sick pay?');
    const path = `${CONVERSATIONS}/${id}/messages`;
    const { body } = await call('GET', path, MESSAGES);

    const { response } = await call('POST', path, MESSAGES, {
      type: 'component_response',
      messageId: body.messages[1].id,
      componentId: 'tell-employer',
      response: { type: 'confirmation', confirmed: true },
    });

    expect(response.status).toBe(422);
  });

  it('shows an interactive component as text to a client without them', async () => {
    const call = client('2026-12-01');
    const id = await startConversation(call, 'Can I get Statutory Sick Pay?');

    const { body } = await call(
      'GET',
      `${CONVERSATIONS}/${id}/messages`,
      MESSAGES,
    );

    expect(body.messages[1]).not.toHaveProperty('components');
    expect(body.messages[1].content).toMatch(/- Self-employed/);
  });

  it('refuses a component response from a version without them', async () => {
    const call = client('2026-12-01');
    const id = await startConversation(call, 'hello');

    const { response } = await call(
      'POST',
      `${CONVERSATIONS}/${id}/messages`,
      MESSAGES,
      {
        type: 'component_response',
        messageId: id,
        componentId: 'x',
        response: { type: 'confirmation', confirmed: true },
      },
    );

    expect(response.status).toBe(422);
  });

  it('refuses a response to a component no longer on the latest message', async () => {
    const call = client('2027-03-01');
    const id = await startConversation(call, 'Can I get Statutory Sick Pay?');
    const path = `${CONVERSATIONS}/${id}/messages`;
    const { body } = await call('GET', path, MESSAGES);
    await call('POST', path, MESSAGES, { content: 'hello' });

    const { response } = await call('POST', path, MESSAGES, {
      type: 'component_response',
      messageId: body.messages[1].id,
      componentId: 'employment-status',
      response: { type: 'single_select', optionId: 'employed' },
    });

    expect(response.status).toBe(409);
  });

  it('refuses a message while a reply is streaming', async () => {
    const call = client('2026-12-01', { delayMs: 5 });
    const id = await startConversation(call, 'hello');
    const path = `${CONVERSATIONS}/${id}/messages`;

    const first = call('POST', path, MESSAGES, { content: 'hello' });
    const { response } = await call('POST', path, MESSAGES, {
      content: 'again',
    });
    await first;

    expect(response.status).toBe(409);
  });

  it('stores nothing from a reply that fails', async () => {
    const call = client('2026-12-01');
    const id = await startConversation(call, 'Show me a failed reply');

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
    await call('POST', `${CONVERSATIONS}/${id}/messages`, MESSAGES, {
      content: 'again',
    });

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

    expect(latest.messages[0].content).toBe('again');
    expect(earlier.messages[0].content).toBe('hello');
    expect(earlier.earlierMessagesUrl).toBeNull();
    expect(earlier.laterMessagesUrl).not.toBeNull();
  });

  it('uses the default version without the header, and says so', async () => {
    const { response } = await client()(
      'POST',
      CONVERSATIONS,
      CONVERSATIONS,
      {},
    );

    expect(response.headers.get('chat-api-version')).toBe('2026-12-01');
  });

  it('refuses a version it does not support', async () => {
    const { response } = await client()(
      'POST',
      CONVERSATIONS,
      CONVERSATIONS,
      {},
      {
        'chat-api-version': '2020-01-01',
      },
    );

    expect(response.status).toBe(422);
  });

  it('refuses a request without an access token', async () => {
    const { response } = await client()(
      'GET',
      `${CONVERSATIONS}/latest`,
      '/v1/conversations/latest',
      undefined,
      {
        authorization: '',
      },
    );

    expect(response.status).toBe(401);
  });
});
