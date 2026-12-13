// Builds an assistant message from the events of its stream.
//
// The stream carries the message's components as they're written. Folding
// the events in order gives the assistant message the API stores and lists
// once the invocation succeeds, and the agent's activities along the way.
import type {
  Activity,
  AssistantMessage,
  Component,
  StreamEvent,
  TextContent,
} from './api-types.ts';
import { textContent } from './api-types.ts';
import { applyPatch } from './json-patch.ts';

type StoredTimes = 'firstOutputAt' | 'createdAt' | 'updatedAt';

/** An assistant message as its stream builds it. It's stored, with its times, when the invocation succeeds. */
export type StreamedAssistantMessage = Omit<AssistantMessage, StoredTimes> &
  Partial<Pick<AssistantMessage, StoredTimes>>;

export type Exchange = {
  status: 'streaming' | 'succeeded' | 'failed';
  conversationId?: string;
  assistantMessage?: StreamedAssistantMessage;
  /** What the agent is doing now, by activity id. */
  activities: Record<string, Activity>;
  error?: string;
};

export const emptyExchange: Exchange = { status: 'streaming', activities: {} };

/** Appends text to the end of the last text content, creating it if needed. */
function appendText(
  content: TextContent[],
  text: string,
  format: TextContent['format'] = content.at(-1)?.format ?? 'markdown',
): TextContent[] {
  const last = content.at(-1);
  if (!last || last.format !== format) {
    return [...content, textContent(text, format)];
  }
  return [...content.slice(0, -1), { ...last, content: last.content + text }];
}

export function applyStreamEvent(
  exchange: Exchange,
  { event, data }: StreamEvent,
): Exchange {
  const assistant = exchange.assistantMessage;
  const components = assistant?.components ?? [];
  const withComponents = (next: Component[]): Exchange =>
    assistant
      ? { ...exchange, assistantMessage: { ...assistant, components: next } }
      : exchange;
  const add = (component: Component) =>
    withComponents([...components, component]);
  const update = (id: string, change: (c: Component) => Component) =>
    withComponents(components.map((c) => (c.id === id ? change(c) : c)));

  switch (event) {
    case 'metadata':
      return data.type === 'conversation'
        ? { ...exchange, conversationId: data.data.conversationId }
        : exchange;
    case 'invokeStarted':
      return {
        ...exchange,
        assistantMessage: {
          id: data.messageId,
          type: 'message',
          messageType: 'assistant',
          receivedAt: data.receivedAt,
          components: [],
          feedback: null,
          feedbackUrl: null,
        },
      };
    case 'invokeSucceeded':
      return assistant
        ? {
            ...exchange,
            status: 'succeeded',
            assistantMessage: {
              ...assistant,
              feedbackUrl: data.feedbackUrl,
              firstOutputAt: data.firstOutputAt,
              createdAt: data.createdAt,
              updatedAt: data.createdAt,
            },
          }
        : exchange;
    case 'invokeFailed':
      return { ...exchange, status: 'failed', error: data.error };

    case 'textComponentStarted':
      return add({ id: data.componentId, type: 'textComponent', content: [] });
    case 'textComponentDelta':
      return update(data.componentId, (c) =>
        c.type === 'textComponent'
          ? {
              ...c,
              content: appendText(c.content, data.delta, data.format),
            }
          : c,
      );
    case 'textComponent':
    case 'structuredComponent':
    case 'unsupportedComponent':
      return add(data.component);

    case 'structuredComponentStarted':
      return add({
        id: data.componentId,
        type: 'structuredComponent',
        component: data.component,
        data: data.data ?? {},
        fallback: data.fallback ?? [],
      } as Component);
    case 'structuredComponentDelta':
      return update(data.componentId, (c) =>
        c.type === 'structuredComponent'
          ? ({
              ...c,
              data: data.patch ? applyPatch(c.data, data.patch) : c.data,
              fallback: data.fallback
                ? appendText(c.fallback, data.fallback)
                : c.fallback,
            } as Component)
          : c,
      );
    case 'structuredComponentSnapshot':
      return update(data.componentId, (c) =>
        c.type === 'structuredComponent'
          ? ({ ...c, data: structuredClone(data.data) } as Component)
          : c,
      );

    case 'unsupportedComponentStarted':
      return add({
        id: data.componentId,
        type: 'unsupportedComponent',
        component: data.component,
        fallback: data.fallback ?? [],
      });
    case 'unsupportedComponentDelta':
      return update(data.componentId, (c) =>
        c.type === 'unsupportedComponent'
          ? { ...c, fallback: appendText(c.fallback, data.fallback) }
          : c,
      );

    case 'textComponentEnded':
    case 'structuredComponentEnded':
    case 'unsupportedComponentEnded':
      return exchange;

    case 'activitySnapshot': {
      const { activityId, ...activity } = data;
      const { [activityId]: _, ...others } = exchange.activities;
      return {
        ...exchange,
        activities:
          activity.data === null
            ? others
            : { ...others, [activityId]: activity },
      };
    }
    case 'activityDelta': {
      const current = exchange.activities[data.activityId];
      if (!current) return exchange;
      return {
        ...exchange,
        activities: {
          ...exchange.activities,
          [data.activityId]: {
            ...current,
            data: applyPatch(current.data, data.patch),
          } as Activity,
        },
      };
    }
  }
}

export const buildExchange = (events: StreamEvent[]) =>
  events.reduce(applyStreamEvent, emptyExchange);

/** The assistant message a successful stream stores. */
export function storedAssistantMessage(
  events: StreamEvent[],
): AssistantMessage {
  const { status, assistantMessage } = buildExchange(events);
  if (status !== 'succeeded' || !assistantMessage) {
    throw new Error('Only a stream that succeeds stores a message');
  }
  return assistantMessage as AssistantMessage;
}

const ENDS = ['invokeSucceeded', 'invokeFailed'];

/** What's wrong with the order of a stream's events, if anything. */
export function streamOrderProblems(events: StreamEvent[]): string[] {
  const problems: string[] = [];
  const body = events.slice(events.findIndex((e) => e.event !== 'metadata'));
  if (body[0]?.event !== 'invokeStarted') {
    problems.push('should start with invokeStarted, after any metadata');
  }
  const end = body.at(-1)?.event ?? '';
  if (!ENDS.includes(end)) {
    problems.push(`should end with one of ${ENDS.join(', ')}`);
  }

  const open = new Set<string>();
  const seen = new Set<string>();
  for (const { event, data } of body.slice(1, -1)) {
    if (ENDS.includes(event) || event === 'invokeStarted') {
      problems.push(`${event} only belongs at the start or end`);
      continue;
    }
    if (!('componentId' in data) && !('component' in data)) continue;
    const id =
      'componentId' in data
        ? data.componentId
        : (data.component as Component).id;
    if (event.endsWith('Started') || !('componentId' in data)) {
      if (seen.has(id)) problems.push(`component ${id} is sent twice`);
      seen.add(id);
      if (event.endsWith('Started')) open.add(id);
    } else if (!open.has(id)) {
      problems.push(`${event} for component ${id}, which isn't open`);
    } else if (event.endsWith('Ended')) {
      open.delete(id);
    }
  }
  if (end === 'invokeSucceeded' && open.size > 0) {
    problems.push(`components never ended: ${[...open].join(', ')}`);
  }
  return problems;
}
