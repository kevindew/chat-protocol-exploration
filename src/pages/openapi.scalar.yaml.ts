import { specForScalar } from '../lib/spec.mjs';

// The OpenAPI document with `components.mediaTypes` references inlined for Scalar.
export function GET() {
  return new Response(specForScalar(), { headers: { 'Content-Type': 'application/yaml; charset=utf-8' } });
}
