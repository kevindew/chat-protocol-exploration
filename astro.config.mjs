import { defineConfig } from 'astro/config';

export default defineConfig({
  devToolbar: { enabled: false },
  // The objects page became the API reference.
  redirects: {
    '/objects/[...version]': '/reference/[...version]',
  },
});
