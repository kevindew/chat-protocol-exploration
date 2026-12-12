// The mock Chat API: a request handler that behaves as the OpenAPI document
// describes, with conversations in memory and a scripted agent.
//
// It's independent of the site, which is static: run it with `pnpm mock`.
import type { ApiVersion, NewUserMessage } from '../lib/api-types.ts';
import {
  createSpecValidator,
  type SpecValidator,
} from '../lib/spec-validator.ts';
import { presentMessage, supportsInteractive } from '../lib/versioned.ts';
import {
  apiVersions,
  defaultVersion,
  specForVersion,
  type OpenApiDocument,
} from '../lib/versions.ts';
import {
  API_VERSION_HEADER,
  error,
  invalid,
  json,
  readJsonBody,
  toValidationDetails,
  versionHeaders,
  type FieldErrors,
} from './http.ts';
import { streamReply, type ReplyTiming } from './replies.ts';
import {
  conversationPath,
  createStore,
  toConversation,
  type StoredConversation,
} from './store.ts';
import { turnFor } from './turns.ts';

export type MockApiOptions = ReplyTiming & {
  /** Messages per page when listing a conversation's messages. */
  pageSize?: number;
};

type Context = {
  request: Request;
  version: ApiVersion;
  endUserId: string;
  params: Record<string, string>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ROUTES: [method: string, pattern: RegExp, name: string][] = [
  ['POST', /^\/v1\/conversations$/, 'createConversation'],
  ['GET', /^\/v1\/conversations\/latest$/, 'getLatestConversation'],
  ['GET', /^\/v1\/conversations\/(?<conversationId>[^/]+)$/, 'getConversation'],
  [
    'GET',
    /^\/v1\/conversations\/(?<conversationId>[^/]+)\/messages$/,
    'listMessages',
  ],
  [
    'POST',
    /^\/v1\/conversations\/(?<conversationId>[^/]+)\/messages$/,
    'addMessage',
  ],
  [
    'POST',
    /^\/v1\/conversations\/(?<conversationId>[^/]+)\/messages\/(?<messageId>[^/]+)\/feedback$/,
    'giveFeedback',
  ],
];

const encodeCursor = (cursor: { before: string } | { after: string }) =>
  Buffer.from(JSON.stringify(cursor)).toString('base64url');

const decodeCursor = (text: string) => {
  try {
    const cursor = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
    if (
      typeof cursor?.before === 'string' ||
      typeof cursor?.after === 'string'
    ) {
      return cursor as { before?: string; after?: string };
    }
  } catch {
    // Falls through to an invalid cursor.
  }
  return undefined;
};

export function createMockApi(spec: OpenApiDocument, options: MockApiOptions) {
  const { pageSize = 100 } = options;
  const store = createStore();
  const versions = apiVersions(spec).map((v) => v.version as ApiVersion);
  const fallbackVersion = defaultVersion(spec) as ApiVersion;
  const validators = new Map<ApiVersion, SpecValidator>(
    versions.map((v) => [v, createSpecValidator(specForVersion(spec, v))]),
  );

  const validateBody = (version: ApiVersion, schema: string, body: unknown) => {
    const errors = validators
      .get(version)!
      .validate(`/components/schemas/${schema}`, body);
    if (errors.length === 0) return undefined;
    const { fieldErrors, formErrors } = toValidationDetails(errors);
    return invalid(fieldErrors, formErrors);
  };

  /** Validates a user message against the schema for its `type`. */
  const validateUserMessage = (version: ApiVersion, body: unknown) => {
    const type = (body as { type?: unknown } | null)?.type ?? 'text';
    if (type === 'text') return validateBody(version, 'TextMessageInput', body);
    if (type === 'component_response') {
      return supportsInteractive(version)
        ? validateBody(version, 'ComponentResponseInput', body)
        : invalid({
            type: [
              'type component_response needs chat-api-version 2027-03-01 or later',
            ],
          });
    }
    return invalid({ type: [`type ${String(type)} isn't a kind of message`] });
  };

  const conversationOr404 = ({ endUserId, params, version }: Context) => {
    const conversation = store.find(endUserId, params.conversationId ?? '');
    return conversation ?? error(404, 'Conversation not found', version);
  };

  const startReply = (
    ctx: Context,
    conversation: StoredConversation,
    input: NewUserMessage,
    isNewConversation = false,
  ) => {
    const result = turnFor(conversation, input, ctx.version);
    if ('response' in result) return result.response;
    return streamReply({
      conversation,
      turn: result.turn,
      version: ctx.version,
      timing: options,
      isNewConversation,
      headers: isNewConversation
        ? { Location: conversationPath(conversation.id) }
        : {},
    });
  };

  const handlers: Record<string, (ctx: Context) => Promise<Response>> = {
    async createConversation(ctx) {
      const read = await readJsonBody(ctx.request, ctx.version);
      if ('response' in read) return read.response;
      const body = read.body ?? {};
      const problem = validateBody(ctx.version, 'CreateConversation', body);
      if (problem) return problem;

      const conversation = store.create(ctx.endUserId);
      const { message } = body as { message?: NewUserMessage };
      if (message) return startReply(ctx, conversation, message, true);
      return json(201, toConversation(conversation), {
        ...versionHeaders(ctx.version),
        Location: conversationPath(conversation.id),
      });
    },

    async getLatestConversation(ctx) {
      const latest = store.latest(ctx.endUserId);
      if (!latest) return error(404, 'No conversations found', ctx.version);
      return new Response(null, {
        status: 303,
        headers: {
          ...versionHeaders(ctx.version),
          Location: conversationPath(latest.id),
        },
      });
    },

    async getConversation(ctx) {
      const conversation = conversationOr404(ctx);
      if (conversation instanceof Response) return conversation;
      return json(200, toConversation(conversation), {
        ...versionHeaders(ctx.version),
        Vary: API_VERSION_HEADER,
      });
    },

    async listMessages(ctx) {
      const conversation = conversationOr404(ctx);
      if (conversation instanceof Response) return conversation;
      const url = new URL(ctx.request.url);
      const cursorText = url.searchParams.get('cursor');
      const cursor = cursorText === null ? {} : decodeCursor(cursorText);
      if (!cursor)
        return invalid({ cursor: ['cursor must be a valid cursor'] });

      const { messages } = conversation;
      const index = (id?: string) => messages.findIndex((m) => m.id === id);
      const end = cursor.before ? index(cursor.before) : messages.length;
      const start = cursor.after
        ? index(cursor.after) + 1
        : Math.max(0, end - pageSize);
      const page = messages.slice(start, cursor.after ? start + pageSize : end);
      const base = `${conversationPath(conversation.id)}/messages`;
      const first = page[0];
      const last = page.at(-1);

      return json(
        200,
        {
          messages: page.map((m) => presentMessage(m, ctx.version)),
          earlierMessagesUrl:
            first && index(first.id) > 0
              ? `${base}?cursor=${encodeCursor({ before: first.id })}`
              : null,
          laterMessagesUrl:
            last && index(last.id) < messages.length - 1
              ? `${base}?cursor=${encodeCursor({ after: last.id })}`
              : null,
        },
        { ...versionHeaders(ctx.version), Vary: API_VERSION_HEADER },
      );
    },

    async addMessage(ctx) {
      const conversation = conversationOr404(ctx);
      if (conversation instanceof Response) return conversation;
      const read = await readJsonBody(ctx.request, ctx.version);
      if ('response' in read) return read.response;
      if (read.body === undefined) {
        return error(422, 'Request body must be valid JSON');
      }
      const problem = validateUserMessage(ctx.version, read.body);
      if (problem) return problem;
      if (conversation.replyInProgress) {
        return error(
          409,
          'The conversation is already replying to a message',
          ctx.version,
        );
      }
      return startReply(ctx, conversation, read.body as NewUserMessage);
    },

    async giveFeedback(ctx) {
      const message = store
        .find(ctx.endUserId, ctx.params.conversationId ?? '')
        ?.messages.find((m) => m.id === ctx.params.messageId);
      if (message?.role !== 'assistant') {
        return error(404, 'Message not found', ctx.version);
      }
      const read = await readJsonBody(ctx.request, ctx.version);
      if ('response' in read) return read.response;
      if (read.body === undefined) {
        return error(422, 'Request body must be valid JSON');
      }
      const problem = validateBody(ctx.version, 'NewFeedback', read.body);
      if (problem) return problem;
      if (message.feedback) {
        return error(409, 'The message already has feedback', ctx.version);
      }
      message.feedback = {
        reaction: (read.body as { reaction: 'positive' | 'negative' }).reaction,
        createdAt: new Date().toISOString(),
      };
      message.feedbackUrl = null;
      return json(201, message.feedback, versionHeaders(ctx.version));
    },
  };

  /** Checks what every operation needs: a token, a version, an end user and well-formed ids. */
  const authorise = (
    request: Request,
    params: Record<string, string>,
  ): { response: Response } | { version: ApiVersion; endUserId: string } => {
    if (!/^Bearer \S+/.test(request.headers.get('authorization') ?? '')) {
      return { response: json(401, { message: 'Unauthorized' }) };
    }
    const fieldErrors: FieldErrors = {};
    const requested = request.headers.get(API_VERSION_HEADER);
    if (requested !== null && !versions.includes(requested as ApiVersion)) {
      fieldErrors[API_VERSION_HEADER] = [
        `${API_VERSION_HEADER} must be one of ${versions.join(', ')}`,
      ];
    }
    const endUserId = request.headers.get('end-user-id') ?? '';
    if (!UUID.test(endUserId)) {
      fieldErrors['end-user-id'] = ['end-user-id must be a valid UUID'];
    }
    for (const [name, value] of Object.entries(params)) {
      if (!UUID.test(value))
        fieldErrors[name] = [`${name} must be a valid UUID`];
    }
    if (Object.keys(fieldErrors).length > 0) {
      return { response: invalid(fieldErrors) };
    }
    return {
      version: (requested ?? fallbackVersion) as ApiVersion,
      endUserId,
    };
  };

  return async function handle(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    for (const [method, pattern, name] of ROUTES) {
      const match = pattern.exec(pathname);
      if (!match || method !== request.method) continue;
      const params = { ...match.groups };
      const authorised = authorise(request, params);
      if ('response' in authorised) return authorised.response;
      return handlers[name]!({ request, params, ...authorised });
    }
    return error(404, 'Not found');
  };
}
