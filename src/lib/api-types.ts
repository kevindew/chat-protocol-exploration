// The API's shapes in their latest version, for the mock and the site's
// demos. openapi/chat-api.yaml is the source of truth: the mock's
// conformance test checks what's built with these types against it.

export type ApiVersion = '2026-12-01' | '2027-03-01' | '2027-06-01';

export type Reaction = 'positive' | 'negative';

export type Feedback = { reaction: Reaction; createdAt: string };

export type MarkdownText = { type: 'markdown'; text: string };
export type PlainText = { type: 'plain'; text: string };
export type TextContent = MarkdownText | PlainText;

export type TextComponent = {
  id: string;
  type: 'textComponent';
  content: TextContent[];
};

export type Option = {
  id: string;
  label: string;
  hint?: string;
  exclusive?: boolean;
};

export type Source = { title: string; url: string };

type Structured<Name extends string, Data> = {
  id: string;
  type: 'structuredComponent';
  component: Name;
  data: Data;
  fallback: TextContent[];
};

export type SourcesComponent = Structured<'sources', { sources: Source[] }>;
export type CalloutComponent = Structured<
  'callout',
  { variant: 'important' | 'warning'; title?: string; content: string }
>;
export type SingleSelectComponent = Structured<
  'singleSelect',
  { prompt: string; options: Option[] }
>;
export type MultipleSelectComponent = Structured<
  'multipleSelect',
  { prompt: string; options: Option[] }
>;
export type ConfirmationComponent = Structured<
  'confirmation',
  { prompt: string; confirmLabel: string; declineLabel: string }
>;

export type RespondableComponent =
  SingleSelectComponent | MultipleSelectComponent | ConfirmationComponent;

export type Link = { label: string; url: string };

export type GuardrailTriggeredComponent = Structured<
  'guardrailTriggered',
  { guardrail: string; title?: string; content: string }
>;
export type AssumptionsComponent = Structured<
  'assumptions',
  { prompt: string; assumptions: string[] }
>;
export type AccordionComponent = Structured<
  'accordion',
  { sections: { heading: string; content: string }[] }
>;
export type GuidingQuestionComponent = Structured<
  'guidingQuestion',
  { prompt: string; options: { label: string; message: string }[] }
>;
export type ActionsComponent = Structured<
  'actions',
  { primary: Link; secondary?: Link[] }
>;

export type WeatherComponent = Structured<
  'weather',
  {
    location: string;
    temperatureC: number;
    conditions: string;
    windKph: number;
    forecast: {
      date: string;
      highC: number;
      lowC: number;
      conditions: string;
    }[];
  }
>;
export type BookingComponent = Structured<
  'booking',
  {
    title: string;
    start: string;
    end?: string;
    status: 'requested' | 'confirmed';
    reference?: string;
  }
>;
export type RefundComponent = Structured<
  'refund',
  {
    orderId: string;
    item: string;
    amount: number;
    currency: string;
    status: 'proposed' | 'issued' | 'cancelled';
  }
>;
export type ItineraryComponent = Structured<
  'itinerary',
  {
    title: string;
    days: { title: string; items: { time: string; title: string }[] }[];
  }
>;
export type TableComponent = Structured<
  'table',
  { caption: string; columns: string[]; rows: string[][] }
>;
export type BarChartComponent = Structured<
  'barChart',
  { title: string; bars: { label: string; value: number }[] }
>;
export type MortgageCalculatorComponent = Structured<
  'mortgageCalculator',
  {
    price: number;
    deposit: number;
    ratePercent: number;
    years: number;
    currency: string;
  }
>;

export type StructuredComponent =
  | SourcesComponent
  | CalloutComponent
  | RespondableComponent
  | GuardrailTriggeredComponent
  | AssumptionsComponent
  | AccordionComponent
  | GuidingQuestionComponent
  | ActionsComponent
  | WeatherComponent
  | BookingComponent
  | RefundComponent
  | ItineraryComponent
  | TableComponent
  | BarChartComponent
  | MortgageCalculatorComponent;

export type UnsupportedComponent = {
  id: string;
  type: 'unsupportedComponent';
  component: string;
  fallback: TextContent[];
};

export type Component =
  TextComponent | StructuredComponent | UnsupportedComponent;

const RESPONDABLE = new Set(['singleSelect', 'multipleSelect', 'confirmation']);

/** Whether the component takes responses: a question or a confirmation. */
export const takesResponses = (
  component: Component,
): component is RespondableComponent =>
  component.type === 'structuredComponent' &&
  RESPONDABLE.has(component.component);

type Response<Name extends string, Data> = {
  type: 'componentResponse';
  component: Name;
  componentId: string;
  data: Data;
};

export type SingleSelectResponse = Response<
  'singleSelect',
  { optionId: string }
>;
export type MultipleSelectResponse = Response<
  'multipleSelect',
  { optionIds: string[] }
>;
export type ConfirmationResponse = Response<
  'confirmation',
  { confirmed: boolean }
>;
export type ComponentResponse =
  SingleSelectResponse | MultipleSelectResponse | ConfirmationResponse;

export type RecordedResponse = ComponentResponse & {
  userMessageId: string;
  createdAt: string;
};

/** What the end user said: text they typed, or a response to a component. Never both. */
type UserMessageContent =
  { components: TextComponent[] } | { response: ComponentResponse };

/** A user message the API has received, before it's stored. */
export type ReceivedUserMessage = {
  id: string;
  type: 'message';
  messageType: 'user';
  receivedAt: string;
} & UserMessageContent;

export type UserMessage = ReceivedUserMessage & { createdAt: string };

export type AssistantMessage = {
  id: string;
  type: 'message';
  messageType: 'assistant';
  receivedAt: string;
  firstOutputAt: string;
  createdAt: string;
  updatedAt: string;
  components: Component[];
  responses?: RecordedResponse[];
  feedback: Feedback | null;
  feedbackUrl: string | null;
};

export type Message = UserMessage | AssistantMessage;

export type MessagesPage = {
  messages: Message[];
  earlierMessagesUrl: string | null;
  laterMessagesUrl: string | null;
};

export type Conversation = {
  id: string;
  type: 'conversation';
  createdAt: string;
  lastActivityAt: string;
  messagesUrl: string;
};

export type TextMessageInput = { content: PlainText[] };
export type ResponseMessageInput = { response: ComponentResponse };
export type NewUserMessage = TextMessageInput | ResponseMessageInput;

/** An operation of a JSON Patch (RFC 6902). */
export type JsonPatchOperation =
  | { op: 'add' | 'replace' | 'test'; path: string; value: unknown }
  | { op: 'remove'; path: string }
  | { op: 'move' | 'copy'; from: string; path: string };

/** What the agent is doing, such as searching. */
export type StatusActivity = { type: 'status'; data: { text: string } | null };
export type Activity = StatusActivity;

export type ConversationMetadata = {
  type: 'conversation';
  data: { conversationId: string; createdAt: string };
};
export type Metadata = ConversationMetadata;

type Event<Name extends string, Data> = { event: Name; data: Data };

/** A stream event, with its `data` parsed. */
export type StreamEvent =
  | Event<'invokeStarted', { messageId: string; receivedAt: string }>
  | Event<
      'invokeSucceeded',
      {
        messageId: string;
        feedbackUrl: string;
        firstOutputAt: string;
        createdAt: string;
      }
    >
  | Event<'invokeFailed', { error: string }>
  | Event<
      'textComponentStarted',
      { componentId: string; contentType: TextContent['type'] }
    >
  | Event<
      'textComponentDelta',
      { componentId: string; delta: string; contentType?: TextContent['type'] }
    >
  | Event<'textComponentEnded', { componentId: string }>
  | Event<'textComponent', { component: TextComponent }>
  | Event<
      'structuredComponentStarted',
      {
        componentId: string;
        component: string;
        data?: Record<string, unknown>;
        fallback?: TextContent[];
      }
    >
  | Event<
      'structuredComponentDelta',
      { componentId: string; patch?: JsonPatchOperation[]; fallback?: string }
    >
  | Event<
      'structuredComponentSnapshot',
      { componentId: string; data: Record<string, unknown> }
    >
  | Event<'structuredComponentEnded', { componentId: string }>
  | Event<'structuredComponent', { component: StructuredComponent }>
  | Event<
      'unsupportedComponentStarted',
      { componentId: string; component: string; fallback?: TextContent[] }
    >
  | Event<
      'unsupportedComponentDelta',
      { componentId: string; fallback: string }
    >
  | Event<'unsupportedComponentEnded', { componentId: string }>
  | Event<'unsupportedComponent', { component: UnsupportedComponent }>
  | Event<'activitySnapshot', { activityId: string } & Activity>
  | Event<'activityDelta', { activityId: string; patch: JsonPatchOperation[] }>
  | Event<'metadata', Metadata>;

export type ApiError = { error: string };
export type ValidationError = ApiError & {
  details: { formErrors: string[]; fieldErrors: Record<string, string[]> };
};

/** The text of text content, joined into one string. */
export const textOf = (content: TextContent[]) =>
  content.map((c) => c.text).join('');
