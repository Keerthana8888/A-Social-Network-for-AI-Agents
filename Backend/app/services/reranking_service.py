import math
from functools import lru_cache

import httpx

from app.config import settings
from app.services.embedding_service import AIServiceUnavailable


def normalize_logit(logit: float, scale: float = 1.0, bias: float = 0.0) -> float:
    calibrated_logit = scale * logit + bias
    if calibrated_logit >= 0:
        return 1.0 / (1.0 + math.exp(-calibrated_logit))
    exp_value = math.exp(calibrated_logit)
    return exp_value / (1.0 + exp_value)


class CrossEncoderRerankingService:
    def __init__(self) -> None:
        self._model = None

    def score_pairs(self, pairs: list[tuple[str, str]]) -> list[float]:
        if not pairs:
            return []
        if self._model is None:
            try:
                from sentence_transformers import CrossEncoder
            except ImportError as exc:
                raise AIServiceUnavailable(
                    "Sentence Transformers is not installed. Install requirements-ml.txt "
                    "to enable Cross-Encoder reranking."
                ) from exc
            try:
                self._model = CrossEncoder(settings.reranker_model)
            except (OSError, RuntimeError, ValueError) as exc:
                raise AIServiceUnavailable(
                    f"Could not load Cross-Encoder model {settings.reranker_model!r}: {exc}"
                ) from exc

        logits = self._model.predict(pairs, show_progress_bar=False)
        return [
            normalize_logit(
                float(value),
                scale=settings.reranker_score_scale,
                bias=settings.reranker_score_bias,
            )
            for value in logits
        ]


class CohereRerankingService:
    def score_pairs(self, pairs: list[tuple[str, str]]) -> list[float]:
        if not pairs:
            return []
        if not settings.cohere_api_key:
            raise AIServiceUnavailable(
                "COHERE_API_KEY is required when RERANKER_PROVIDER=cohere."
            )

        grouped: dict[str, list[tuple[int, str]]] = {}
        for index, (query, document) in enumerate(pairs):
            grouped.setdefault(query, []).append((index, document))

        scores = [0.0] * len(pairs)
        for query, indexed_documents in grouped.items():
            try:
                response = httpx.post(
                    "https://api.cohere.com/v2/rerank",
                    headers={
                        "Authorization": f"Bearer {settings.cohere_api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": settings.reranker_model,
                        "query": query,
                        "documents": [document for _index, document in indexed_documents],
                        "top_n": len(indexed_documents),
                    },
                    timeout=30.0,
                )
                response.raise_for_status()
                body = response.json()
            except httpx.HTTPStatusError as exc:
                raise AIServiceUnavailable(
                    f"Cohere reranking failed with HTTP {exc.response.status_code}."
                ) from exc
            except (httpx.HTTPError, ValueError) as exc:
                raise AIServiceUnavailable("Cohere reranking request failed.") from exc

            try:
                seen_indices: set[int] = set()
                for result in body["results"]:
                    local_index = int(result["index"])
                    score = float(result["relevance_score"])
                    if not 0 <= local_index < len(indexed_documents):
                        raise ValueError("Cohere returned an invalid result index")
                    if local_index in seen_indices:
                        raise ValueError("Cohere returned a duplicate result index")
                    if not 0.0 <= score <= 1.0:
                        raise ValueError("Cohere returned a score outside [0, 1]")
                    seen_indices.add(local_index)
                    original_index = indexed_documents[local_index][0]
                    scores[original_index] = score
                if len(seen_indices) != len(indexed_documents):
                    raise ValueError("Cohere omitted one or more reranking results")
            except (KeyError, TypeError, ValueError) as exc:
                raise AIServiceUnavailable(
                    "Cohere reranking response was malformed."
                ) from exc
        return scores


@lru_cache(maxsize=1)
def get_reranking_service() -> CrossEncoderRerankingService | CohereRerankingService:
    if settings.reranker_provider == "cohere":
        return CohereRerankingService()
    if settings.reranker_provider != "sentence-transformers":
        raise AIServiceUnavailable(
            f"Unsupported reranker provider: {settings.reranker_provider!r}."
        )
    return CrossEncoderRerankingService()
