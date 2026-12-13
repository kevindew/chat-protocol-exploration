// The end user’s responses to components. Their shape is still open (see
// NOTES.md).
import { z } from 'zod';
import { named, md } from '../registry.ts';
import { ComponentId } from './components.ts';

export const SingleSelectResponseData = named(
  'SingleSelectResponseData',
  z.strictObject({ optionId: z.string() }),
);

export const SingleSelectResponse = named(
  'SingleSelectResponse',
  z.strictObject({
    type: z.literal('componentResponse').meta({
      description:
        'The kind of response. Other kinds can be added in new versions.',
    }),
    component: z.literal('singleSelect'),
    componentId: ComponentId,
    data: SingleSelectResponseData,
  }),
);

export const MultipleSelectResponseData = named(
  'MultipleSelectResponseData',
  z.strictObject({
    optionIds: z.array(z.string()).min(1).meta({ uniqueItems: true }),
  }),
);

export const MultipleSelectResponse = named(
  'MultipleSelectResponse',
  z.strictObject({
    type: z.literal('componentResponse').meta({
      description:
        'The kind of response. Other kinds can be added in new versions.',
    }),
    component: z.literal('multipleSelect'),
    componentId: ComponentId,
    data: MultipleSelectResponseData,
  }),
);

export const ConfirmationResponseData = named(
  'ConfirmationResponseData',
  z.strictObject({ confirmed: z.boolean() }),
);

export const ConfirmationResponse = named(
  'ConfirmationResponse',
  z.strictObject({
    type: z.literal('componentResponse').meta({
      description:
        'The kind of response. Other kinds can be added in new versions.',
    }),
    component: z.literal('confirmation'),
    componentId: ComponentId,
    data: ConfirmationResponseData,
  }),
);

export const ComponentResponse = named(
  'ComponentResponse',
  z
    .discriminatedUnion('component', [
      SingleSelectResponse,
      MultipleSelectResponse,
      ConfirmationResponse,
    ])
    .meta({
      description: md`
        A response to a structured component. \`component\` is the kind of
        component it responds to, and the shape of \`data\` depends on it.

        The component must accept responses. Normally only components on
        the conversation's latest assistant message do.

        Only components that show the answer take responses: questions with
        options and confirmations. A component that only suggests what to
        say, such as a guiding question, has the client send the end user's
        choice as an ordinary text message.
      `,
    }),
);

export const RecordedSingleSelectResponse = named(
  'RecordedSingleSelectResponse',
  z.strictObject({
    type: z.literal('componentResponse'),
    component: z.literal('singleSelect'),
    componentId: ComponentId,
    userMessageId: z
      .uuid()
      .meta({ description: 'The user message that gave the response.' }),
    createdAt: z.iso.datetime(),
    data: SingleSelectResponseData,
  }),
);

export const RecordedMultipleSelectResponse = named(
  'RecordedMultipleSelectResponse',
  z.strictObject({
    type: z.literal('componentResponse'),
    component: z.literal('multipleSelect'),
    componentId: ComponentId,
    userMessageId: z
      .uuid()
      .meta({ description: 'The user message that gave the response.' }),
    createdAt: z.iso.datetime(),
    data: MultipleSelectResponseData,
  }),
);

export const RecordedConfirmationResponse = named(
  'RecordedConfirmationResponse',
  z.strictObject({
    type: z.literal('componentResponse'),
    component: z.literal('confirmation'),
    componentId: ComponentId,
    userMessageId: z
      .uuid()
      .meta({ description: 'The user message that gave the response.' }),
    createdAt: z.iso.datetime(),
    data: ConfirmationResponseData,
  }),
);

export const RecordedResponse = named(
  'RecordedResponse',
  z
    .discriminatedUnion('component', [
      RecordedSingleSelectResponse,
      RecordedMultipleSelectResponse,
      RecordedConfirmationResponse,
    ])
    .meta({
      description: md`
        A response to one of the message's components, as recorded on the
        assistant message. It is the user message's \`response\`, with the
        user message's id and when it was given.
      `,
    }),
);
