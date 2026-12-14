/** A path on the site, under the base path it's served from, such as GitHub Pages' `/chat-protocol-exploration`. */
export const sitePath = (path: string) =>
  `${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`;
