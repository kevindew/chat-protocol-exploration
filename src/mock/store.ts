// The mock's conversations, kept in memory in the API's latest shape.
import { randomUUID } from 'node:crypto';
import type {
  AssistantMessage,
  Conversation,
  Message,
} from '../lib/api-types.ts';

export type StoredConversation = {
  id: string;
  endUserId: string;
  createdAt: string;
  updatedAt: string;
  replyInProgress: boolean;
  messages: Message[];
};

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export const conversationPath = (id: string) => `/v1/conversations/${id}`;

export function createStore() {
  const conversations = new Map<string, StoredConversation>();

  return {
    create(endUserId: string): StoredConversation {
      const now = new Date().toISOString();
      const conversation = {
        id: randomUUID(),
        endUserId,
        createdAt: now,
        updatedAt: now,
        replyInProgress: false,
        messages: [],
      };
      conversations.set(conversation.id, conversation);
      return conversation;
    },

    /** The end user's conversation, or nothing if it's someone else's. */
    find(endUserId: string, id: string) {
      const conversation = conversations.get(id);
      return conversation?.endUserId === endUserId ? conversation : undefined;
    },

    latest(endUserId: string) {
      return [...conversations.values()]
        .filter((c) => c.endUserId === endUserId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    },
  };
}

export type Store = ReturnType<typeof createStore>;

export function toConversation(stored: StoredConversation): Conversation {
  return {
    id: stored.id,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
    expiresAt: new Date(
      Date.parse(stored.updatedAt) + ONE_YEAR_MS,
    ).toISOString(),
    replyInProgress: stored.replyInProgress,
    messagesUrl: `${conversationPath(stored.id)}/messages`,
  };
}

/** The last assistant message, whose components can still be responded to. */
export const latestAssistantMessage = (conversation: StoredConversation) =>
  conversation.messages.findLast(
    (m): m is AssistantMessage => m.role === 'assistant',
  );
