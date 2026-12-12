import { readSpecText } from '../lib/spec.ts';

// The OpenAPI document as written, describing every version.
export function GET() {
  return new Response(readSpecText(), {
    headers: { 'Content-Type': 'application/yaml; charset=utf-8' },
  });
}
