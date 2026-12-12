// Renders messages as HTML, the way a client might show them. Used both
// when the site is built and in the browser, so it returns strings.
import type {
  Activity,
  AssistantMessage,
  Component,
  ComponentResponse,
  InteractiveComponent,
  RecordedResponse,
  StructuredComponent,
  TextContent,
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
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');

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

const renderText = (content: TextContent[]) =>
  content
    .map((c) =>
      c.type === 'markdown'
        ? renderMarkdown(c.text)
        : `<p>${escapeHtml(c.text).replace(/\n/g, '<br>')}</p>`,
    )
    .join('');

const chosenOptionIds = (response?: ComponentResponse) => {
  if (response?.component === 'singleSelect') return [response.data.optionId];
  if (response?.component === 'multipleSelect') return response.data.optionIds;
  return [];
};

function renderInteractive(
  component: InteractiveComponent,
  response?: ComponentResponse,
) {
  const prompt = `<p class="component__prompt">${escapeHtml(component.data.prompt)}</p>`;
  const answered = response
    ? '<p class="component__answered">Answered</p>'
    : '';

  if (component.component === 'confirmation') {
    const confirmed =
      response?.component === 'confirmation'
        ? response.data.confirmed
        : undefined;
    const button = (label: string, primary: boolean, chosen: boolean) =>
      `<span class="button${primary ? '' : ' button--secondary'}"${chosen ? ' aria-current="true"' : ''}>${escapeHtml(label)}${chosen ? ' ✓' : ''}</span>`;
    return `<div class="component">${prompt}<div class="component__buttons">${button(component.data.confirmLabel, true, confirmed === true)}${button(component.data.declineLabel, false, confirmed === false)}</div>${answered}</div>`;
  }

  const chosen = chosenOptionIds(response);
  const control =
    component.component === 'singleSelect'
      ? 'component__control--radio'
      : 'component__control--checkbox';
  const options = component.data.options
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

function renderStructured(
  component: StructuredComponent,
  response?: ComponentResponse,
) {
  switch (component.component) {
    case 'sources': {
      const links = component.data.sources
        .map(
          (source) =>
            `<li><a href="${escapeHtml(source.url)}">${escapeHtml(source.title)}</a></li>`,
        )
        .join('');
      return `<div class="component component--sources"><p class="component__heading">Sources</p><ul>${links}</ul></div>`;
    }
    case 'callout': {
      const { variant, title, content } = component.data;
      const heading = title
        ? `<p class="callout__title">${escapeHtml(title)}</p>`
        : '';
      return `<div class="component callout callout--${variant}">${heading}<p>${escapeHtml(content)}</p></div>`;
    }
    default:
      return renderInteractive(component, response);
  }
}

/** The current response to each component: the latest by `createdAt`. */
const latestResponses = (responses: RecordedResponse[] = []) =>
  new Map(
    [...responses]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((r) => [r.componentId, r]),
  );

export function renderComponent(
  component: Component,
  response?: ComponentResponse,
) {
  switch (component.type) {
    case 'textComponent':
      return `<div class="text-component">${renderText(component.content)}</div>`;
    case 'structuredComponent':
      return renderStructured(component, response);
    case 'unsupportedComponent':
      return `<div class="component component--unsupported">${renderText(component.fallback)}<p class="component__note">Shown as text: this version doesn’t have <code>${escapeHtml(component.component)}</code></p></div>`;
  }
}

/** What the agent is doing, shown while it works. */
export function renderActivities(activities: Record<string, Activity>) {
  return Object.values(activities)
    .map((activity) =>
      activity.type === 'status' && activity.data
        ? `<p class="chat__activity"><span class="chat__spinner" aria-hidden="true"></span>${escapeHtml(activity.data.text)}</p>`
        : '',
    )
    .join('');
}

export function renderMessage(
  message: Pick<UserMessage, 'role' | 'components'> | AssistantMessage,
  {
    streaming = false,
    error,
    activities = '',
  }: { streaming?: boolean; error?: string; activities?: string } = {},
) {
  const isUser = message.role === 'user';
  const classes = [
    'chat__message',
    isUser ? 'chat__message--user' : '',
    error ? 'chat__message--failed' : '',
  ].filter(Boolean);
  const responses = latestResponses(
    'responses' in message ? message.responses : [],
  );
  const parts: string[] = message.components.map((c) =>
    renderComponent(c, responses.get(c.id)),
  );
  if (activities) parts.push(activities);
  else if (streaming) {
    const last = message.components.at(-1);
    if (last?.type === 'textComponent') {
      parts[parts.length - 1] = withCursor(parts.at(-1)!);
    } else {
      parts.push('<p><span class="chat__cursor"></span></p>');
    }
  }
  const failure = error
    ? `<p class="chat__error">${escapeHtml(error)}</p>`
    : '';
  return `<div class="${classes.join(' ')}"><span class="chat__role">${isUser ? 'User' : 'Assistant'}</span>${parts.join('')}${failure}</div>`;
}

// Put the cursor at the end of the last line of text, not on a line of its
// own after it.
function withCursor(html: string) {
  const cursor = '<span class="chat__cursor"></span>';
  const lastClose = html.match(/<\/(p|li)>(?:<\/[ou]l>)?(?:<\/div>)?$/);
  if (!lastClose || lastClose.index === undefined)
    return `${html}<p>${cursor}</p>`;
  return `${html.slice(0, lastClose.index)}${cursor}${html.slice(lastClose.index)}`;
}
