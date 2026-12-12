// The API's shapes in their latest version, for the mock and the site's
// demos. openapi/chat-api.yaml is the source of truth: the mock's
// conformance test checks what's built with these types against it.

export type ApiVersion = '2026-12-01' | '2027-03-01';

export type Reaction = 'positive' | 'negative';

export type Feedback = { reaction: Reaction; createdAt: string };

export type Option = {
  id: string;
  label: string;
  hint?: string;
  exclusive?: boolean;
};

export type SingleSelectResponse = { type: 'single_select'; optionId: string };
export type MultipleSelectResponse = {
  type: 'multiple_select';
  optionIds: string[];
};
export type ConfirmationResponse = { type: 'confirmation'; confirmed: boolean };
export type ComponentResponse =
  SingleSelectResponse | MultipleSelectResponse | ConfirmationResponse;

export type SingleSelectComponent = {
  id: string;
  type: 'single_select';
  prompt: string;
  options: Option[];
  response: SingleSelectResponse | null;
};
export type MultipleSelectComponent = {
  id: string;
  type: 'multiple_select';
  prompt: string;
  options: Option[];
  response: MultipleSelectResponse | null;
};
export type ConfirmationComponent = {
  id: string;
  type: 'confirmation';
  prompt: string;
  confirmLabel: string;
  declineLabel: string;
  response: ConfirmationResponse | null;
};
export type InteractiveComponent =
  SingleSelectComponent | MultipleSelectComponent | ConfirmationComponent;

export type Source = { title: string; url: string };
export type SourcesComponent = {
  id: string;
  type: 'sources';
  sources: Source[];
};
export type CalloutComponent = {
  id: string;
  type: 'callout';
  variant: 'important' | 'warning';
  title?: string;
  content: string;
};
export type DisplayComponent = SourcesComponent | CalloutComponent;

export type Component = DisplayComponent | InteractiveComponent;

/** Whether the end user responds to the component, rather than reads it. */
export const isInteractive = (
  component: Component,
): component is InteractiveComponent => 'response' in component;

export type RespondedComponent = {
  messageId: string;
  componentId: string;
  response: ComponentResponse;
};

export type UserMessage = {
  id: string;
  role: 'user';
  content: string;
  createdAt: string;
  componentResponse?: RespondedComponent;
};

export type AssistantMessage = {
  id: string;
  role: 'assistant';
  content: string;
  components?: Component[];
  createdAt: string;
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
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  replyInProgress: boolean;
  messagesUrl: string;
};

export type TextMessageInput = { type?: 'text'; content: string };
export type ComponentResponseInput = {
  type: 'component_response';
  messageId: string;
  componentId: string;
  response: ComponentResponse;
};
export type NewUserMessage = TextMessageInput | ComponentResponseInput;

/** A reply stream event, with its `data` parsed. */
export type ReplyEvent =
  | {
      event: 'conversation.created';
      data: { conversationId: string; createdAt: string };
    }
  | {
      event: 'user_message.received';
      data: {
        messageId: string;
        content: string;
        createdAt: string;
        componentResponse?: RespondedComponent;
      };
    }
  | {
      event: 'assistant_message.started';
      data: { messageId: string; createdAt: string };
    }
  | {
      event: 'assistant_message.delta';
      data: { messageId: string; delta: string };
    }
  | {
      event: 'assistant_message.component';
      data: { messageId: string; component: Component };
    }
  | {
      event: 'assistant_message.completed';
      data: { messageId: string; feedbackUrl: string };
    }
  | { event: 'error'; data: { error: string } };

export type ApiError = { error: string };
export type ValidationError = ApiError & {
  details: { formErrors: string[]; fieldErrors: Record<string, string[]> };
};
