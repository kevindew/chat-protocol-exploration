// Renders messages as HTML, the way a client might show them. Used both
// when the site is built and in the browser, so it returns strings.
import type {
  AssistantMessage,
  Component,
  DisplayComponent,
  InteractiveComponent,
  UserMessage,
} from '../lib/api-types.ts';

export const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const inline = (text: string) =>
  escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`(.+?)`/g, '<code>$1</code>');

/** The little Markdown the agent writes: paragraphs, lists and emphasis. */
export function renderMarkdown(text: string) {
  return text
    .split(/\n{2,}/)
    .filter((block) => block.trim() !== '')
    .map((block) => {
      const lines = block.split('\n');
      if (lines.every((line) => line.startsWith('- '))) {
        const items = lines.map((line) => `<li>${inline(line.slice(2))}</li>`);
        return `<ul>${items.join('')}</ul>`;
      }
      return `<p>${lines.map(inline).join('<br>')}</p>`;
    })
    .join('');
}

const chosenOptionIds = (component: InteractiveComponent) => {
  const { response } = component;
  if (response?.type === 'single_select') return [response.optionId];
  if (response?.type === 'multiple_select') return response.optionIds;
  return [];
};

function renderDisplayComponent(component: DisplayComponent) {
  if (component.type === 'sources') {
    const links = component.sources
      .map(
        (source) =>
          `<li><a href="${escapeHtml(source.url)}">${escapeHtml(source.title)}</a></li>`,
      )
      .join('');
    return `<div class="component component--sources"><p class="component__heading">Sources</p><ul>${links}</ul></div>`;
  }
  const title = component.title
    ? `<p class="callout__title">${escapeHtml(component.title)}</p>`
    : '';
  return `<div class="component callout callout--${component.variant}">${title}<p>${escapeHtml(component.content)}</p></div>`;
}

export function renderComponent(component: Component) {
  if (component.type === 'sources' || component.type === 'callout') {
    return renderDisplayComponent(component);
  }
  const prompt = `<p class="component__prompt">${escapeHtml(component.prompt)}</p>`;
  const answered = component.response
    ? '<p class="component__answered">Answered</p>'
    : '';

  if (component.type === 'confirmation') {
    const confirmed = component.response?.confirmed;
    const button = (label: string, primary: boolean, chosen: boolean) =>
      `<span class="button${primary ? '' : ' button--secondary'}"${chosen ? ' aria-current="true"' : ''}>${escapeHtml(label)}${chosen ? ' ✓' : ''}</span>`;
    return `<div class="component">${prompt}<div class="component__buttons">${button(component.confirmLabel, true, confirmed === true)}${button(component.declineLabel, false, confirmed === false)}</div>${answered}</div>`;
  }

  const chosen = chosenOptionIds(component);
  const control =
    component.type === 'single_select'
      ? 'component__control--radio'
      : 'component__control--checkbox';
  const options = component.options
    .map((option) => {
      const divider = option.exclusive
        ? '<p class="component__divider">or</p>'
        : '';
      const state = chosen.includes(option.id)
        ? ' component__option--chosen'
        : '';
      return `${divider}<div class="component__option${state}"><span class="component__control ${control}"></span>${escapeHtml(option.label)}</div>`;
    })
    .join('');
  return `<div class="component">${prompt}${options}${answered}</div>`;
}

export function renderMessage(
  message: Pick<UserMessage, 'role' | 'content'> | AssistantMessage,
  { streaming = false, error }: { streaming?: boolean; error?: string } = {},
) {
  const isUser = message.role === 'user';
  const classes = [
    'chat__message',
    isUser ? 'chat__message--user' : '',
    error ? 'chat__message--failed' : '',
  ].filter(Boolean);
  const components =
    'components' in message && message.components
      ? message.components.map(renderComponent).join('')
      : '';
  const text = isUser
    ? `<p>${escapeHtml(message.content)}</p>`
    : renderMarkdown(message.content);
  const content = streaming ? withCursor(text) : text;
  const failure = error
    ? `<p class="chat__error">${escapeHtml(error)}</p>`
    : '';
  return `<div class="${classes.join(' ')}"><span class="chat__role">${isUser ? 'User' : 'Assistant'}</span>${content}${components}${failure}</div>`;
}

// Put the cursor at the end of the last line of text, not on a line of its
// own after it.
function withCursor(html: string) {
  const cursor = '<span class="chat__cursor"></span>';
  const lastClose = html.match(/<\/(p|li)>(?:<\/[ou]l>)?$/);
  if (!lastClose || lastClose.index === undefined) return `<p>${cursor}</p>`;
  return `${html.slice(0, lastClose.index)}${cursor}${html.slice(lastClose.index)}`;
}
