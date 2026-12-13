import httpx

from app.config import settings


class ContentRejected(ValueError):
    pass


class ModerationUnavailable(RuntimeError):
    pass


def moderate_post(title: str, content: str) -> None:
    if not settings.moderation_url:
        if settings.moderation_required:
            raise ModerationUnavailable("Content moderation service is required but not configured")
        return

    headers = {}
    if settings.moderation_api_key:
        headers["Authorization"] = f"Bearer {settings.moderation_api_key}"
    try:
        response = httpx.post(
            settings.moderation_url,
            json={"input": {"title": title, "content": content}},
            headers=headers,
            timeout=settings.moderation_timeout_seconds,
        )
        response.raise_for_status()
        result = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise ModerationUnavailable("Content moderation service request failed") from exc

    if not isinstance(result, dict) or not isinstance(result.get("safe"), bool):
        raise ModerationUnavailable(
            "Content moderation service returned an invalid response"
        )
    if not result["safe"]:
        raise ContentRejected("Post content was rejected by the safety guardrail")
