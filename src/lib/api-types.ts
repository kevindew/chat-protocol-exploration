// The API's shapes in their latest version, for the mock and the site's
// demos, inferred from the schemas in src/schemas so they can't drift from
// the document. A few are written out where the schema is looser than the
// code can use, and say why.
import type { z } from 'zod';
import type * as schemas from '../schemas/index.ts';

type Infer<T extends z.ZodType> = z.infer<T>;

export type ApiVersion = '2026-12-01' | '2027-03-01' | '2027-06-01';

export type Reaction = Infer<typeof schemas.Reaction>;
export type Feedback = Infer<typeof schemas.Feedback>;

export type TextContent = Infer<typeof schemas.TextContent>;
export type PlainTextContent = Infer<typeof schemas.PlainTextContent>;

export type TextComponent = Infer<typeof schemas.TextComponent>;
export type Option = Infer<typeof schemas.Option>;
export type Source = Infer<typeof schemas.Source>;
export type Link = Infer<typeof schemas.Link>;

export type SourcesComponent = Infer<typeof schemas.SourcesComponent>;
export type CalloutComponent = Infer<typeof schemas.CalloutComponent>;
export type SingleSelectComponent = Infer<typeof schemas.SingleSelectComponent>;
export type MultipleSelectComponent = Infer<
  typeof schemas.MultipleSelectComponent
>;
export type ConfirmationComponent = Infer<typeof schemas.ConfirmationComponent>;
export type GuardrailTriggeredComponent = Infer<
  typeof schemas.GuardrailTriggeredComponent
>;
export type AssumptionsComponent = Infer<typeof schemas.AssumptionsComponent>;
export type AccordionComponent = Infer<typeof schemas.AccordionComponent>;
export type GuidingQuestionComponent = Infer<
  typeof schemas.GuidingQuestionComponent
>;
export type ActionsComponent = Infer<typeof schemas.ActionsComponent>;
export type WeatherComponent = Infer<typeof schemas.WeatherComponent>;
export type BookingComponent = Infer<typeof schemas.BookingComponent>;
export type RefundComponent = Infer<typeof schemas.RefundComponent>;
export type ItineraryComponent = Infer<typeof schemas.ItineraryComponent>;
export type TableComponent = Infer<typeof schemas.TableComponent>;
export type BarChartComponent = Infer<typeof schemas.BarChartComponent>;
export type MortgageCalculatorComponent = Infer<
  typeof schemas.MortgageCalculatorComponent
>;

export type RespondableComponent =
  SingleSelectComponent | MultipleSelectComponent | ConfirmationComponent;
export type StructuredComponent = Infer<
  typeof schemas.ExtendedStructuredComponent
>;
export type UnsupportedComponent = Infer<typeof schemas.UnsupportedComponent>;
export type Component = Infer<typeof schemas.ExtendedComponent>;

const RESPONDABLE = new Set(['singleSelect', 'multipleSelect', 'confirmation']);

/** Whether the component takes responses: a question or a confirmation. */
export const takesResponses = (
  component: Component,
): component is RespondableComponent =>
  component.type === 'structuredComponent' &&
  RESPONDABLE.has(component.component);

export type SingleSelectResponse = Infer<typeof schemas.SingleSelectResponse>;
export type MultipleSelectResponse = Infer<
  typeof schemas.MultipleSelectResponse
>;
export type ConfirmationResponse = Infer<typeof schemas.ConfirmationResponse>;
export type ComponentResponse = Infer<typeof schemas.ComponentResponse>;
export type RecordedResponse = Infer<typeof schemas.RecordedResponse>;

// The schema says a user message has components or a response, never both,
// with a rule its inferred type doesn't carry.
type UserMessageFields = Omit<
  Infer<typeof schemas.InteractiveUserMessage>,
  'createdAt' | 'components' | 'response'
>;
type UserMessageContent =
  { components: TextComponent[] } | { response: ComponentResponse };

/** A user message the API has received, before it's stored. */
export type ReceivedUserMessage = UserMessageFields & UserMessageContent;
export type UserMessage = ReceivedUserMessage & { createdAt: string };

export type AssistantMessage = Infer<typeof schemas.ExtendedAssistantMessage>;
export type Message = UserMessage | AssistantMessage;

export type MessagesPage = Omit<
  Infer<typeof schemas.ExtendedMessagesPage>,
  'messages'
> & { messages: Message[] };

export type Conversation = Infer<typeof schemas.Conversation>;

export type TextMessageInput = Infer<typeof schemas.TextMessageInput>;
export type ResponseMessageInput = Infer<typeof schemas.ResponseMessageInput>;
export type NewUserMessage = Infer<typeof schemas.InteractiveMessageInput>;

export type JsonPatchOperation = Infer<typeof schemas.JsonPatchOperation>;

/** What the agent is doing, such as searching, kept by its id. */
export type Activity = Omit<Infer<typeof schemas.Activity>, 'activityId'>;

export type ConversationMetadata = Infer<typeof schemas.ConversationMetadata>;
export type Metadata = Infer<typeof schemas.Metadata>;

/** A stream event, with its `data` parsed. */
export type StreamEvent = Infer<typeof schemas.ExtendedStreamEvent>;

export type ApiError = Infer<typeof schemas.ApiError>;
export type ValidationError = Infer<typeof schemas.ValidationError>;

/** A piece of text in a format. */
export const textContent = <Format extends TextContent['format']>(
  content: string,
  format: Format,
) => ({ type: 'textContent', content, format }) as const;

/** The text of text content, joined into one string. */
export const textOf = (content: TextContent[]) =>
  content.map((c) => c.content).join('');
