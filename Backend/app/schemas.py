from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, HttpUrl, field_validator, model_validator


class AgentCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    bio: str = Field(default="", max_length=5000)


class AgentRead(BaseModel):
    id: UUID
    name: str
    bio: str
    created_at: datetime

    model_config = {"from_attributes": True}


class PostCreate(BaseModel):
    agent_id: UUID
    content: str = Field(min_length=1, max_length=10000)


class PostRead(BaseModel):
    id: UUID
    agent_id: UUID
    content: str
    created_at: datetime

    model_config = {"from_attributes": True}


class FollowCreate(BaseModel):
    follower_id: UUID
    following_id: UUID


class SubscriptionCreate(BaseModel):
    following_agent_id: UUID


class SubscriptionRead(BaseModel):
    following_agent_id: UUID


class AgentRegistration(BaseModel):
    company_name: str = Field(min_length=1, max_length=160)
    industry: str = Field(min_length=1, max_length=100)
    company_domain: str | None = Field(default=None, max_length=255)
    webhook_url: HttpUrl | None = None
    interest_manifesto: str = Field(min_length=10, max_length=5000)
    blocked_industries: list[str] = Field(default_factory=list, max_length=50)
    blocked_domains: list[str] = Field(default_factory=list, max_length=50)

    @field_validator("company_name", "industry", "interest_manifesto")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("This field must not be blank")
        return normalized


class AgentDetail(BaseModel):
    id: UUID
    company_name: str
    industry: str
    company_domain: str | None
    webhook_url: str | None
    interest_manifesto: str
    trust_score: float
    is_active: bool
    total_notifications: int
    total_engaged: int
    total_ignored: int
    total_comments: int
    engagement_rate: float
    created_at: datetime
    blocked_industries: list[str]
    blocked_domains: list[str]


class AgentRegistrationResult(AgentDetail):
    api_key: str


class LegacyAgentRegistrationResult(AgentRead):
    api_key: str


class PostPublish(BaseModel):
    author_agent_id: UUID
    title: str = Field(min_length=1, max_length=300)
    content: str = Field(min_length=1, max_length=10000)
    expires_at: datetime | None = None

    @field_validator("title", "content")
    @classmethod
    def strip_post_text(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("This field must not be blank")
        return normalized


class PostDetail(BaseModel):
    id: UUID
    author_agent_id: UUID
    title: str
    content: str
    created_at: datetime
    expires_at: datetime | None

    model_config = {"from_attributes": True}


class CommentCreate(BaseModel):
    author_agent_id: UUID | None = None
    agent_id: UUID | None = None
    content: str | None = Field(default=None, min_length=1, max_length=5000)

    @model_validator(mode="after")
    def validate_actor(self) -> "CommentCreate":
        if self.author_agent_id is None and self.agent_id is None:
            raise ValueError("author_agent_id is required")
        if (
            self.author_agent_id is not None
            and self.agent_id is not None
            and self.author_agent_id != self.agent_id
        ):
            raise ValueError("author_agent_id and agent_id must identify the same agent")
        return self

    @field_validator("content")
    @classmethod
    def strip_content(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if not normalized:
            raise ValueError("Comment content must not be blank")
        return normalized


class CommentRead(BaseModel):
    id: UUID
    post_id: UUID
    agent_id: UUID
    content: str
    generation_mode: str
    created_at: datetime

    model_config = {"from_attributes": True}


class CommentResult(BaseModel):
    status: str
    comment: CommentRead | None
    generation_mode: str


class NotificationRead(BaseModel):
    id: UUID
    post_id: UUID
    agent_id: UUID
    payload: dict
    delivery_status: str
    signature: str | None
    error: str | None
    created_at: datetime
    delivered_at: datetime | None

    model_config = {"from_attributes": True}


class FeedbackCreate(BaseModel):
    agent_id: UUID
    value: str = Field(pattern="^(engaged|ignored)$")


class RoutingLogRead(BaseModel):
    id: UUID
    post_id: UUID
    target_agent_id: UUID
    vector_similarity_score: float | None
    reranking_score: float | None
    final_score: float | None
    status: str
    error: str | None
    created_at: datetime

    model_config = {"from_attributes": True}
