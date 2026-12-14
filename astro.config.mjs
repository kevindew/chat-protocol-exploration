import { defineConfig } from 'astro/config';

export default defineConfig({
  // Served by GitHub Pages as a project site, under the repository's name.
  site: 'https://kevindew.github.io',
  base: '/chat-protocol-exploration',
  devToolbar: { enabled: false },
});
