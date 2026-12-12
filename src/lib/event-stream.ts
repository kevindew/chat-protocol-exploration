// A parser for the `text/event-stream` format, following the WHATWG rules
// OpenAPI 3.2 points to: a blank line ends an event, lines starting with `:`
// are comments, `data` lines are joined with newlines, and unknown fields
// are ignored.

export type ServerSentEvent = {
  event?: string;
  data: string;
  id?: string;
  retry?: number;
};

type EventFields = Omit<ServerSentEvent, 'data'>;

/** Parses a whole stream. */
export function parseEventStream(text: string): ServerSentEvent[] {
  const parser = createEventStreamParser();
  return [...parser.push(text), ...parser.end()];
}

/**
 * Parses a stream as it arrives: `push` each chunk and get back the events
 * it completed, then `end` when the stream closes.
 */
export function createEventStreamParser() {
  let buffer = '';
  let fields: EventFields = {};
  let dataLines: string[] = [];

  const dispatch = (): ServerSentEvent | undefined => {
    const event =
      dataLines.length > 0
        ? { ...fields, data: dataLines.join('\n') }
        : undefined;
    fields = {};
    dataLines = [];
    return event;
  };

  const readField = (line: string) => {
    const colon = line.indexOf(':');
    const name = colon === -1 ? line : line.slice(0, colon);
    const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
    switch (name) {
      case 'data':
        dataLines.push(value);
        break;
      case 'event':
      case 'id':
        fields[name] = value;
        break;
      case 'retry':
        if (/^\d+$/.test(value)) fields.retry = Number(value);
        break;
    }
  };

  const processLines = (lines: string[]) => {
    const events: ServerSentEvent[] = [];
    for (const line of lines) {
      if (line === '') {
        const event = dispatch();
        if (event) events.push(event);
      } else if (!line.startsWith(':')) {
        readField(line);
      }
    }
    return events;
  };

  return {
    push(chunk: string): ServerSentEvent[] {
      const lines = (buffer + chunk).split(/\r\n|\r|\n/);
      buffer = lines.pop() ?? '';
      return processLines(lines);
    },
    end(): ServerSentEvent[] {
      const events = processLines(buffer ? [buffer] : []);
      buffer = '';
      // An event without its closing blank line is discarded.
      fields = {};
      dataLines = [];
      return events;
    },
  };
}

/** Serialises one event, ending with the blank line that dispatches it. */
export function formatServerSentEvent({ event, data }: ServerSentEvent) {
  const lines = event ? [`event: ${event}`] : [];
  for (const line of data.split('\n')) lines.push(`data: ${line}`);
  return `${lines.join('\n')}\n\n`;
}
