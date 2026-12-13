from functools import lru_cache

import httpx

from app.config import settings


class AIServiceUnavailable(RuntimeError):
    pass


class SentenceTransformerEmbeddingService:
    def __init__(self) -> None:
        self._model = None

    def embed(self, text: str) -> list[float]:
        if self._model is None:
            try:
                from sentence_transformers import SentenceTransformer
            except ImportError as exc:
                raise AIServiceUnavailable(
                    "Sentence Transformers is not installed. Install requirements-ml.txt "
                    "to enable semantic routing."
                ) from exc
            try:
                self._model = SentenceTransformer(settings.embedding_model)
            except (OSError, RuntimeError, ValueError) as exc:
                raise AIServiceUnavailable(
                    f"Could not load embedding model {settings.embedding_model!r}: {exc}"
                ) from exc

        vector = self._model.encode(text, normalize_embeddings=True)
        values = vector.tolist()
        if len(values) != settings.embedding_dimensions:
            raise AIServiceUnavailable(
                f"Embedding model returned {len(values)} dimensions; "
                f"expected {settings.embedding_dimensions}."
            )
        return values


class OpenAIEmbeddingService:
    def embed(self, text: str) -> list[float]:
        if not settings.openai_api_key:
            raise AIServiceUnavailable(
                "OPENAI_API_KEY is required when EMBEDDING_PROVIDER=openai."
            )
        try:
            response = httpx.post(
                "https://api.openai.com/v1/embeddings",
                headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                json={
                    "model": settings.embedding_model,
                    "input": text,
                    "dimensions": settings.embedding_dimensions,
                },
                timeout=30.0,
            )
            response.raise_for_status()
            body = response.json()
        except httpx.HTTPStatusError as exc:
            raise AIServiceUnavailable(
                f"OpenAI embedding request failed with HTTP {exc.response.status_code}."
            ) from exc
        except (httpx.HTTPError, ValueError) as exc:
            raise AIServiceUnavailable("OpenAI embedding request failed.") from exc

        try:
            values = [float(value) for value in body["data"][0]["embedding"]]
        except (KeyError, IndexError, TypeError, ValueError) as exc:
            raise AIServiceUnavailable(
                "OpenAI embedding response did not contain a valid vector."
            ) from exc
        if len(values) != settings.embedding_dimensions:
            raise AIServiceUnavailable(
                f"OpenAI returned {len(values)} dimensions; "
                f"expected {settings.embedding_dimensions}."
            )
        norm = sum(value * value for value in values) ** 0.5
        if norm == 0.0:
            raise AIServiceUnavailable("OpenAI returned a zero-length embedding.")
        return [value / norm for value in values]


@lru_cache(maxsize=1)
def get_embedding_service() -> SentenceTransformerEmbeddingService | OpenAIEmbeddingService:
    if settings.embedding_provider == "openai":
        return OpenAIEmbeddingService()
    if settings.embedding_provider == "sentence-transformers":
        return SentenceTransformerEmbeddingService()
    raise AIServiceUnavailable(
        f"Unsupported embedding provider: {settings.embedding_provider!r}."
    )
