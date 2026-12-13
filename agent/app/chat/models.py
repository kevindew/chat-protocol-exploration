"""The API's messages and stream events that the agent takes and sends.

They mirror the schemas of the same names in the OpenAPI document, for
the parts the agent uses, and the tests check what they produce against
it. Fields are snake_case here and camelCase in JSON.
"""

from datetime import UTC, datetime
from typing import Annotated, Literal, get_args
from uuid import UUID, uuid4

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    SerializerFunctionWrapHandler,
    TypeAdapter,
    model_serializer,
    model_validator,
)
from pydantic.alias_generators import to_camel

Version = Literal["2026-12-01", "2027-03-01", "2027-06-01"]
VERSIONS: tuple[Version, ...] = get_args(Version)
"""The API's versions, oldest first."""


class ApiModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        validate_by_name=True,
        validate_by_alias=True,
        serialize_by_alias=True,
        extra="forbid",
        frozen=True,
    )

    def to_json(self) -> dict:
        """The model as the API's JSON, leaving out optional fields not given."""
        return self.model_dump(mode="json", exclude_none=True)


# Text


class TextContent(ApiModel):
    type: Literal["textContent"] = "textContent"
    content: str
    format: Literal["markdown", "plain"]

    @classmethod
    def markdown(cls, content: str) -> "TextContent":
        return cls(content=content, format="markdown")


Fallback = Annotated[list[TextContent], Field(min_length=1)]


class TextComponent(ApiModel):
    id: UUID = Field(default_factory=uuid4)
    type: Literal["textComponent"] = "textComponent"
    content: Annotated[list[TextContent], Field(min_length=1)]


# Structured components


class Source(ApiModel):
    title: str
    url: str


class Option(ApiModel):
    id: str
    label: str
    hint: str | None = None
    exclusive: bool | None = None


class GuidingQuestionOption(ApiModel):
    label: str
    message: str


class SourcesData(ApiModel):
    sources: Annotated[list[Source], Field(min_length=1)]


class CalloutData(ApiModel):
    variant: Literal["important", "warning"]
    title: str | None = None
    content: str


class SelectData(ApiModel):
    prompt: str
    options: Annotated[list[Option], Field(min_length=1)]


class ConfirmationData(ApiModel):
    prompt: str
    confirm_label: str
    decline_label: str


class GuidingQuestionData(ApiModel):
    prompt: str
    options: Annotated[list[GuidingQuestionOption], Field(min_length=1)]


class GuardrailTriggeredData(ApiModel):
    guardrail: str
    title: str | None = None
    content: str


class StructuredComponentBase(ApiModel):
    id: UUID = Field(default_factory=uuid4)
    type: Literal["structuredComponent"] = "structuredComponent"
    fallback: Fallback


class SourcesComponent(StructuredComponentBase):
    component: Literal["sources"] = "sources"
    data: SourcesData


class CalloutComponent(StructuredComponentBase):
    component: Literal["callout"] = "callout"
    data: CalloutData


class SingleSelectComponent(StructuredComponentBase):
    component: Literal["singleSelect"] = "singleSelect"
    data: SelectData


class MultipleSelectComponent(StructuredComponentBase):
    component: Literal["multipleSelect"] = "multipleSelect"
    data: SelectData


class ConfirmationComponent(StructuredComponentBase):
    component: Literal["confirmation"] = "confirmation"
    data: ConfirmationData


class GuidingQuestionComponent(StructuredComponentBase):
    component: Literal["guidingQuestion"] = "guidingQuestion"
    data: GuidingQuestionData


class GuardrailTriggeredComponent(StructuredComponentBase):
    component: Literal["guardrailTriggered"] = "guardrailTriggered"
    data: GuardrailTriggeredData


StructuredComponent = Annotated[
    SourcesComponent
    | CalloutComponent
    | SingleSelectComponent
    | MultipleSelectComponent
    | ConfirmationComponent
    | GuidingQuestionComponent
    | GuardrailTriggeredComponent,
    Field(discriminator="component"),
]
STRUCTURED_COMPONENT: TypeAdapter[StructuredComponent] = TypeAdapter(StructuredComponent)


# Responses and the user message


class SingleSelectResponseData(ApiModel):
    option_id: str


class MultipleSelectResponseData(ApiModel):
    option_ids: Annotated[list[str], Field(min_length=1)]


class ConfirmationResponseData(ApiModel):
    confirmed: bool


class _Response(ApiModel):
    type: Literal["componentResponse"] = "componentResponse"
    component_id: UUID


class SingleSelectResponse(_Response):
    component: Literal["singleSelect"] = "singleSelect"
    data: SingleSelectResponseData


class MultipleSelectResponse(_Response):
    component: Literal["multipleSelect"] = "multipleSelect"
    data: MultipleSelectResponseData


class ConfirmationResponse(_Response):
    component: Literal["confirmation"] = "confirmation"
    data: ConfirmationResponseData


ComponentResponse = Annotated[
    SingleSelectResponse | MultipleSelectResponse | ConfirmationResponse, Field(discriminator="component")
]


class UserMessage(ApiModel):
    """The InteractiveUserMessage schema, which takes a DisplayUserMessage too.

    It has text the end user typed, in `components`, or a response to a
    component, never both.
    """

    id: UUID
    type: Literal["message"] = "message"
    message_type: Literal["user"] = "user"
    received_at: datetime
    created_at: datetime
    components: Annotated[list[TextComponent], Field(min_length=1)] | None = None
    response: ComponentResponse | None = None

    @model_validator(mode="after")
    def _text_or_response(self) -> "UserMessage":
        if (self.components is None) == (self.response is None):
            raise ValueError("A user message has components or a response, never both")
        return self

    @classmethod
    def new(cls, text: str, response: "ComponentResponse | None" = None) -> "UserMessage":
        """A user message as the API would store it, for trying the agent."""
        now = datetime.now(UTC)
        content = (
            {"response": response}
            if response
            else {"components": [TextComponent(content=[TextContent(content=text, format="plain")])]}
        )
        return cls(id=uuid4(), received_at=now, created_at=now, **content)

    @property
    def text(self) -> str:
        """What the end user typed, or nothing for a response."""
        return "".join(content.content for component in self.components or [] for content in component.content)


class InvocationPayload(ApiModel):
    """What the API invokes the agent with. Not part of the public API."""

    version: Version
    end_user_id: str
    user_message: UserMessage


# Stream events


class TextComponentStartedData(ApiModel):
    component_id: UUID
    format: Literal["markdown"] = "markdown"


class TextComponentDeltaData(ApiModel):
    component_id: UUID
    delta: Annotated[str, Field(min_length=1)]


class TextComponentEndedData(ApiModel):
    component_id: UUID


class TextComponentEventData(ApiModel):
    component: TextComponent


class StructuredComponentEventData(ApiModel):
    component: StructuredComponent


class Status(ApiModel):
    text: str


class StatusActivity(ApiModel):
    activity_id: UUID
    type: Literal["status"] = "status"
    data: Status | None
    """None clears the activity."""

    @model_serializer(mode="wrap")
    def _keep_cleared_data(self, handler: SerializerFunctionWrapHandler) -> dict:
        # The API sends a cleared activity's data as null, which to_json
        # would otherwise leave out.
        serialized = handler(self)
        serialized.setdefault("data", None)
        return serialized


class InvokeStartedData(ApiModel):
    message_id: UUID
    received_at: datetime


class InvokeSucceededData(ApiModel):
    message_id: UUID
    feedback_url: str
    first_output_at: datetime
    created_at: datetime


class Error(ApiModel):
    error: str


class TextComponentStartedEvent(ApiModel):
    event: Literal["textComponentStarted"] = "textComponentStarted"
    data: TextComponentStartedData


class TextComponentDeltaEvent(ApiModel):
    event: Literal["textComponentDelta"] = "textComponentDelta"
    data: TextComponentDeltaData


class TextComponentEndedEvent(ApiModel):
    event: Literal["textComponentEnded"] = "textComponentEnded"
    data: TextComponentEndedData


class TextComponentEvent(ApiModel):
    event: Literal["textComponent"] = "textComponent"
    data: TextComponentEventData


class StructuredComponentEvent(ApiModel):
    event: Literal["structuredComponent"] = "structuredComponent"
    data: StructuredComponentEventData


class ActivitySnapshotEvent(ApiModel):
    event: Literal["activitySnapshot"] = "activitySnapshot"
    data: StatusActivity


class InvokeStartedEvent(ApiModel):
    event: Literal["invokeStarted"] = "invokeStarted"
    data: InvokeStartedData


class InvokeSucceededEvent(ApiModel):
    event: Literal["invokeSucceeded"] = "invokeSucceeded"
    data: InvokeSucceededData


class InvokeFailedEvent(ApiModel):
    event: Literal["invokeFailed"] = "invokeFailed"
    data: Error


AgentEvent = Annotated[
    TextComponentStartedEvent
    | TextComponentDeltaEvent
    | TextComponentEndedEvent
    | TextComponentEvent
    | StructuredComponentEvent
    | ActivitySnapshotEvent,
    Field(discriminator="event"),
]
"""An event the agent sends."""
AGENT_EVENT: TypeAdapter[AgentEvent] = TypeAdapter(AgentEvent)

StreamEvent = Annotated[
    AgentEvent | InvokeStartedEvent | InvokeSucceededEvent | InvokeFailedEvent, Field(discriminator="event")
]
"""An event the API sends: the agent's, and the invocation's."""
