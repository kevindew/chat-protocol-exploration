// Renders messages as HTML, the way a client might show them. Used both
// when the site is built and in the browser, so it returns strings.
import {
  takesResponses,
  type Activity,
  type Component,
  type ComponentResponse,
  type Message,
  type RespondableComponent,
  type RecordedResponse,
  type StructuredComponent,
  type TextContent,
  textContent,
} from '../lib/api-types.ts';
import { responseAsText } from '../lib/responses.ts';
import { monthlyRepayment } from './mortgage.ts';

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
      c.format === 'markdown'
        ? renderMarkdown(c.content)
        : `<p>${escapeHtml(c.content).replace(/\n/g, '<br>')}</p>`,
    )
    .join('');

const chosenOptionIds = (response?: ComponentResponse) => {
  if (response?.component === 'singleSelect') return [response.data.optionId];
  if (response?.component === 'multipleSelect') return response.data.optionIds;
  return [];
};

function renderRespondable(
  component: RespondableComponent,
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

const formatMoney = (amount: number, currency: string) =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);

// en-GB puts "at" between a date and a time: "Tuesday 15 December, 10:00"
// reads better in a card.
const formatDate = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...options })
    .format(new Date(date))
    .replace(' at ', ', ');

const link = (l: { label: string; url: string }, secondary: boolean) =>
  `<a class="button${secondary ? ' button--secondary' : ''}" href="${escapeHtml(l.url)}">${escapeHtml(l.label)}</a>`;

function renderStructured(
  component: StructuredComponent,
  { response, earlier }: { response?: ComponentResponse; earlier: boolean },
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
    case 'guardrailTriggered': {
      const { title, content } = component.data;
      const heading = title
        ? `<strong class="guardrail__title">${escapeHtml(title)}</strong>`
        : '';
      return `<div class="component guardrail"><span class="guardrail__icon" aria-hidden="true">!</span><div><span class="visually-hidden">Warning:</span>${heading}<p>${escapeHtml(content)}</p></div></div>`;
    }
    case 'assumptions': {
      const { prompt, assumptions } = component.data;
      // Once the conversation has moved on, the answer has been corrected
      // or stands, so the buttons are switched off.
      const state = earlier ? ' button--disabled' : '';
      const buttons = assumptions
        .map(
          (a) =>
            `<span class="button button--secondary${state}">${escapeHtml(a)}</span>`,
        )
        .join('');
      return `<div class="component"><p class="component__prompt">${escapeHtml(prompt)}</p><div class="component__buttons">${buttons}</div></div>`;
    }
    case 'accordion': {
      const sections = component.data.sections
        .map(
          (s) =>
            `<details class="accordion__section"><summary>${escapeHtml(s.heading)}</summary><p>${escapeHtml(s.content)}</p></details>`,
        )
        .join('');
      return `<div class="component accordion">${sections}</div>`;
    }
    case 'guidingQuestion': {
      const { prompt, options } = component.data;
      // The offer has expired once the conversation moves on: the question
      // stays as a line of text, and the options go.
      if (earlier) {
        return `<div class="component"><p class="secondary">${escapeHtml(prompt)}</p></div>`;
      }
      const buttons = options
        .map(
          (o) =>
            `<span class="button button--secondary">${escapeHtml(o.label)}</span>`,
        )
        .join('');
      return `<div class="component"><p class="component__prompt">${escapeHtml(prompt)}</p><div class="component__buttons">${buttons}</div></div>`;
    }
    case 'actions': {
      const { primary, secondary = [] } = component.data;
      return `<div class="component component__buttons">${[link(primary, false), ...secondary.map((l) => link(l, true))].join('')}</div>`;
    }
    case 'weather': {
      // While it streams, a forecast can have only its location.
      const { location, temperatureC, conditions, windKph, forecast } =
        component.data;
      const heading = `<p class="component__heading">${escapeHtml(location)}</p>`;
      if (forecast === undefined) {
        return `<div class="component card-component">${heading}</div>`;
      }
      const days = forecast
        .map(
          (d) =>
            `<li><span>${formatDate(d.date, { weekday: 'short' })}</span> ${escapeHtml(d.conditions)}, ${d.lowC}° to ${d.highC}°</li>`,
        )
        .join('');
      return `<div class="component card-component">${heading}<p class="weather__now">${temperatureC}°C</p><p>${escapeHtml(conditions)}, wind ${windKph} km/h</p><ul class="weather__forecast">${days}</ul></div>`;
    }
    case 'booking': {
      const { title, start, end, status, reference } = component.data;
      const when = formatDate(start, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      });
      const until = end
        ? ` to ${formatDate(end, { hour: '2-digit', minute: '2-digit' })}`
        : '';
      const ref = reference
        ? `<p class="secondary">Reference ${escapeHtml(reference)}</p>`
        : '';
      return `<div class="component card-component"><p class="component__heading">${escapeHtml(title)}</p><p>${when}${until}</p><strong class="tag ${status === 'confirmed' ? 'tag--green' : 'tag--grey'}">${status === 'confirmed' ? 'Confirmed' : 'Requested'}</strong>${ref}</div>`;
    }
    case 'refund': {
      const { orderId, item, amount, currency, status } = component.data;
      const tag = {
        proposed: ['tag--grey', 'Proposed'],
        issued: ['tag--green', 'Issued'],
        cancelled: ['tag--red', 'Cancelled'],
      }[status];
      return `<div class="component card-component"><p class="component__heading">Refund for order ${escapeHtml(orderId)}</p><p>${escapeHtml(item)}: ${formatMoney(amount, currency)}</p><strong class="tag ${tag[0]}">${tag[1]}</strong></div>`;
    }
    case 'itinerary': {
      const days = component.data.days
        .map((day, i) => {
          const items = day.items
            .map(
              (item) =>
                `<li><span class="itinerary__time">${escapeHtml(item.time)}</span> ${escapeHtml(item.title)}</li>`,
            )
            .join('');
          return `<p class="itinerary__day">Day ${i + 1}: ${escapeHtml(day.title)}</p><ul class="itinerary__items">${items}</ul>`;
        })
        .join('');
      return `<div class="component card-component"><p class="component__heading">${escapeHtml(component.data.title)}</p>${days}</div>`;
    }
    case 'table': {
      const { caption, columns, rows } = component.data;
      const head = columns
        .map((c) => `<th scope="col">${escapeHtml(c)}</th>`)
        .join('');
      const body = rows
        .map(
          (row) =>
            `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`,
        )
        .join('');
      return `<div class="component"><table class="table"><caption class="component__heading">${escapeHtml(caption)}</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
    }
    case 'barChart': {
      const { title, bars } = component.data;
      const max = Math.max(...bars.map((b) => b.value), 1);
      const rows = bars
        .map(
          (b) =>
            `<li class="bar-chart__bar"><span class="bar-chart__label">${escapeHtml(b.label)}</span><span class="bar-chart__fill" style="width: ${((b.value / max) * 100).toFixed(1)}%"></span><span>${b.value}</span></li>`,
        )
        .join('');
      return `<div class="component"><p class="component__heading">${escapeHtml(title)}</p><ul class="bar-chart">${rows}</ul></div>`;
    }
    case 'mortgageCalculator': {
      const { price, deposit, ratePercent, years, currency } = component.data;
      const monthly = monthlyRepayment(price - deposit, ratePercent, years);
      const field = (label: string, value: string) =>
        `<div class="calculator__field"><span class="calculator__label">${label}</span><span class="calculator__value">${value}</span></div>`;
      return `<div class="component card-component"><p class="component__heading">Mortgage repayments</p><div class="calculator">${field('Price', formatMoney(price, currency))}${field('Deposit', formatMoney(deposit, currency))}${field('Interest rate', `${ratePercent}%`)}${field('Term', `${years} years`)}</div><p>About <strong>${formatMoney(Math.round(monthly), currency)} a month</strong></p></div>`;
    }
    default:
      return renderRespondable(component, response);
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
  {
    response,
    earlier = false,
  }: { response?: ComponentResponse; earlier?: boolean } = {},
) {
  switch (component.type) {
    case 'textComponent':
      return `<div class="text-component">${renderText(component.content)}</div>`;
    case 'structuredComponent':
      return renderStructured(component, { response, earlier });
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

/** What the end user chose, from the component in the conversation the response answers. */
function responseInWords(response: ComponentResponse, conversation: Message[]) {
  const component = conversation
    .flatMap((m) => (m.messageType === 'assistant' ? m.components : []))
    .find((c) => c.id === response.componentId);
  return component && takesResponses(component)
    ? responseAsText(component, response)
    : '';
}

export function renderMessage(
  message: {
    messageType: Message['messageType'];
    components?: Component[];
    response?: ComponentResponse;
    responses?: RecordedResponse[];
  },
  {
    streaming = false,
    error,
    activities = '',
    earlier = false,
    conversation = [],
  }: {
    streaming?: boolean;
    error?: string;
    activities?: string;
    /** Whether a later message follows, so this is no longer the latest. */
    earlier?: boolean;
    /** The messages around it, to find the component a response answers. */
    conversation?: Message[];
  } = {},
) {
  const isUser = message.messageType === 'user';
  const classes = [
    'chat__message',
    isUser ? 'chat__message--user' : '',
    error ? 'chat__message--failed' : '',
  ].filter(Boolean);
  const responses = latestResponses(message.responses);
  const components = message.components ?? [];
  const parts: string[] = components.map((c) =>
    renderComponent(c, { response: responses.get(c.id), earlier }),
  );
  if (message.response) {
    const text = responseInWords(message.response, conversation);
    parts.push(
      `<div class="text-component">${renderText([textContent(text, 'plain')])}</div>`,
    );
  }
  if (activities) parts.push(activities);
  else if (streaming) {
    const last = components.at(-1);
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

/** Messages as a client shows a conversation, the latest last. */
export const renderConversation = (messages: Message[]) =>
  messages
    .map((m, i) =>
      renderMessage(m, {
        earlier: i < messages.length - 1,
        conversation: messages,
      }),
    )
    .join('');
