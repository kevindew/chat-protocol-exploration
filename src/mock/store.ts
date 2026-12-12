// The mock's conversations, kept in memory in the API's latest shape.
import { randomUUID } from 'node:crypto';
import type { AssistantMessage, Conversation } from '../lib/api-types.ts';
import type { StoredMessage } from '../lib/versioned.ts';

export type StoredConversation = {
  id: string;
  endUserId: string;
  createdAt: string;
  lastActivityAt: string;
  /** Whether the agent is working on a message, so another must wait. */
  invoking: boolean;
  messages: StoredMessage[];
};

export const conversationPath = (id: string) => `/conversations/${id}`;

export function createStore() {
  const conversations = new Map<string, StoredConversation>();

  return {
    create(endUserId: string): StoredConversation {
      const now = new Date().toISOString();
      const conversation = {
        id: randomUUID(),
        endUserId,
        createdAt: now,
        lastActivityAt: now,
        invoking: false,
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
        .sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt))[0];
    },
  };
}

export type Store = ReturnType<typeof createStore>;

export function toConversation(stored: StoredConversation): Conversation {
  return {
    id: stored.id,
    type: 'conversation',
    createdAt: stored.createdAt,
    lastActivityAt: stored.lastActivityAt,
    messagesUrl: `${conversationPath(stored.id)}/messages`,
  };
}

/** The last assistant message, whose components can still be responded to. */
export const latestAssistantMessage = (conversation: StoredConversation) =>
  conversation.messages.findLast(
    (m): m is AssistantMessage => m.messageType === 'assistant',
  );
