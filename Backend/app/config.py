import os
from dataclasses import dataclass

from dotenv import load_dotenv

load_dotenv()

_embedding_provider = os.getenv("EMBEDDING_PROVIDER", "sentence-transformers")
_reranker_provider = os.getenv("RERANKER_PROVIDER", "sentence-transformers")


@dataclass(frozen=True)
class Settings:
    database_url: str = os.getenv(
        "DATABASE_URL", "sqlite:///./agent_social_network_v2.db"
    )
    redis_url: str | None = os.getenv("REDIS_URL")
    ollama_url: str = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434")
    ollama_model: str = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")
    groq_api_key: str = os.getenv("GROQ_API_KEY", "")
    groq_model: str = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")
    webhook_secret: str = os.getenv("WEBHOOK_SECRET", "")
    moderation_url: str = os.getenv("MODERATION_URL", "")
    moderation_api_key: str = os.getenv("MODERATION_API_KEY", "")
    moderation_required: bool = os.getenv("MODERATION_REQUIRED", "false").lower() == "true"
    moderation_timeout_seconds: float = float(
        os.getenv("MODERATION_TIMEOUT_SECONDS", "5")
    )
    embedding_provider: str = _embedding_provider
    embedding_dimensions: int = int(
        os.getenv(
            "EMBEDDING_DIMENSIONS",
            "1536" if _embedding_provider == "openai" else "384",
        )
    )
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    webhook_timeout_seconds: float = float(
        os.getenv("WEBHOOK_TIMEOUT_SECONDS", "5")
    )
    embedding_model: str = os.getenv(
        "EMBEDDING_MODEL",
        "text-embedding-3-small"
        if _embedding_provider == "openai"
        else "sentence-transformers/all-MiniLM-L6-v2",
    )
    reranker_provider: str = _reranker_provider
    cohere_api_key: str = os.getenv("COHERE_API_KEY", "")
    reranker_model: str = os.getenv(
        "RERANKER_MODEL",
        "rerank-v3.5"
        if _reranker_provider == "cohere"
        else "cross-encoder/ms-marco-MiniLM-L-6-v2",
    )
    reranker_score_scale: float = float(
        os.getenv("RERANKER_SCORE_SCALE", "0.9620635305363391")
    )
    reranker_score_bias: float = float(
        os.getenv("RERANKER_SCORE_BIAS", "6.112904510100535")
    )
    auto_create_schema: bool = os.getenv("AUTO_CREATE_SCHEMA", "true").lower() == "true"
    routing_top_k: int = 50
    relevance_threshold: float = float(os.getenv("RELEVANCE_THRESHOLD", "0.75"))
    max_notifications_per_post: int = 5
    min_trust_score: float = 0.01


settings = Settings()
