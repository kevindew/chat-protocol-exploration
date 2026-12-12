import { readSpecText } from '../lib/spec.mjs';

// The OpenAPI document as written.
export function GET() {
  return new Response(readSpecText(), { headers: { 'Content-Type': 'application/yaml; charset=utf-8' } });
}
