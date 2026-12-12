import { specForScalar } from '../../lib/spec.ts';

// The document, prepared for Scalar.
export function GET() {
  return new Response(specForScalar(), {
    headers: { 'Content-Type': 'application/yaml; charset=utf-8' },
  });
}
