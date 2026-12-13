/** The way back from a concept page. */
export const conceptBreadcrumbs = [
  { text: 'Home', href: '/' },
  { text: 'Concepts', href: '/concepts/' },
];

// The concept pages, in the order a reader new to the API should take them.
export const concepts = [
  {
    href: '/concepts/conversations/',
    title: 'Conversations and messages',
    text: 'What the API holds for each end user, and how a client reads it.',
  },
  {
    href: '/concepts/components/',
    title: 'Components',
    text: 'What messages are made of: text, and structured parts such as questions.',
  },
  {
    href: '/concepts/streaming/',
    title: 'Streaming',
    text: 'How the assistant’s message arrives as events, a component at a time.',
  },
  {
    href: '/concepts/versions/',
    title: 'Versions',
    text: 'How clients that lag behind the API keep working.',
  },
  {
    href: '/concepts/user-input/',
    title: 'Messages from the end user',
    text: 'Text the end user types, and responses to questions and confirmations.',
  },
  {
    href: '/concepts/from-ag-ui/',
    title: 'From AG-UI to this API',
    text: 'Where the design started, what it kept and what it changed.',
  },
];
