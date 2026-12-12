import type { APIContext } from 'astro';
import { loadSpec, specForScalar } from '../../lib/spec.ts';
import { apiVersions } from '../../lib/versions.ts';

// One version's document, prepared for Scalar.
export function getStaticPaths() {
  return apiVersions(loadSpec()).map(({ version }) => ({
    params: { version },
  }));
}

export function GET({ params }: APIContext) {
  return new Response(specForScalar(params.version ?? ''), {
    headers: { 'Content-Type': 'application/yaml; charset=utf-8' },
  });
}
