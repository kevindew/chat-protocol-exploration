// Serves the mock Chat API over HTTP: `pnpm mock`.
//
// It allows requests from any origin, so pages served from elsewhere, such
// as the site's API reference, can send requests to it.
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { Readable } from 'node:stream';
import { loadSpec } from '../lib/spec.ts';
import { createMockApi } from './api.ts';

const PORT = Number(process.env.PORT ?? 4010);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, content-type, end-user-id, chat-api-version',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Expose-Headers': 'chat-api-version, location, vary',
};

const handle = createMockApi(loadSpec(), { delayMs: 60 });

function toRequest(req: IncomingMessage, signal: AbortSignal): Request {
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  return new Request(`http://localhost:${PORT}${req.url}`, {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body: hasBody ? (Readable.toWeb(req) as ReadableStream) : undefined,
    duplex: 'half',
    signal,
  } as RequestInit);
}

async function send(response: Response, res: ServerResponse) {
  res.writeHead(response.status, {
    ...Object.fromEntries(response.headers),
    ...CORS_HEADERS,
  });
  if (!response.body) return res.end();
  // Flush each chunk as it comes, so streamed messages arrive as they happen.
  for await (const chunk of response.body) res.write(chunk);
  res.end();
}

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS).end();
    return;
  }
  const aborted = new AbortController();
  res.on('close', () => aborted.abort());
  try {
    const response = await handle(toRequest(req, aborted.signal));
    await send(response, res);
  } catch (error) {
    if (aborted.signal.aborted) return;
    console.error(error);
    if (!res.headersSent) res.writeHead(500, CORS_HEADERS);
    res.end(JSON.stringify({ error: 'Internal server error' }));
  }
}).listen(PORT, () => {
  console.log(`Mock Chat API running at http://localhost:${PORT}`);
});
