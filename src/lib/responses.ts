// What the end user chose, in words, from a response and the component it
// answers: how a client shows a response, and how the API gives one to a
// version without responses.
import type { ComponentResponse, RespondableComponent } from './api-types.ts';

/** The options a response chose, if the component has options. */
export const chosenIds = (response: ComponentResponse) =>
  response.component === 'singleSelect'
    ? [response.data.optionId]
    : response.component === 'multipleSelect'
      ? response.data.optionIds
      : [];

export function responseAsText(
  component: RespondableComponent,
  response: ComponentResponse,
) {
  if (component.component === 'confirmation') {
    const confirmed =
      response.component === 'confirmation' && response.data.confirmed;
    return confirmed
      ? component.data.confirmLabel
      : component.data.declineLabel;
  }
  const ids = chosenIds(response);
  return component.data.options
    .filter((o) => ids.includes(o.id))
    .map((o) => o.label)
    .join(', ');
}
