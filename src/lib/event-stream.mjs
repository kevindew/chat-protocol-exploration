// A small parser for the `text/event-stream` format, following the
// WHATWG rules OpenAPI 3.2 points to: blank lines end an event, lines
// starting with `:` are comments, multiple `data` lines are joined with
// newlines, and unknown fields are ignored.
//
// Shared by the example checker, the site's stream viewer and its tests.

const KNOWN_FIELDS = new Set(['event', 'data', 'id', 'retry']);

/**
 * Parses complete event-stream text into an array of events, each with the
 * fields it set (`event`, `data`, `id`, `retry`).
 * @param {string} text
 */
export function parseEventStream(text) {
  const parser = createEventStreamParser();
  const events = parser.push(text);
  return events.concat(parser.end());
}

/**
 * An incremental parser: `push` text as it arrives and get back the events
 * it completed, then call `end` when the stream closes.
 */
export function createEventStreamParser() {
  let buffer = '';
  let current = {};
  let data = [];

  const dispatch = () => {
    if (data.length === 0) {
      current = {};
      return null;
    }
    const event = { ...current, data: data.join('\n') };
    current = {};
    data = [];
    return event;
  };

  const processLine = (line, out) => {
    if (line === '') {
      const event = dispatch();
      if (event) out.push(event);
      return;
    }
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (!KNOWN_FIELDS.has(field)) return;
    if (field === 'data') data.push(value);
    else if (field === 'retry') {
      if (/^\d+$/.test(value)) current.retry = Number(value);
    } else current[field] = value;
  };

  return {
    push(chunk) {
      buffer += chunk;
      const out = [];
      const lines = buffer.split(/\r\n|\r|\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) processLine(line, out);
      return out;
    },
    end() {
      const out = [];
      if (buffer) processLine(buffer, out);
      buffer = '';
      // An unterminated final event is discarded, as the WHATWG rules say.
      current = {};
      data = [];
      return out;
    },
  };
}
