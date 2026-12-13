import hashlib
import hmac
import ipaddress
import socket
from urllib.parse import urlsplit


class UnsafeWebhookDestination(ValueError):
    pass


def sign_payload(payload: bytes, secret: str) -> str:
    digest = hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def verify_signature(payload: bytes, signature: str, secret: str) -> bool:
    if not secret or not signature:
        return False
    return hmac.compare_digest(sign_payload(payload, secret), signature)


def validate_webhook_destination(url: str) -> None:
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname:
        raise UnsafeWebhookDestination("Webhook URL must use HTTPS")
    hostname = parsed.hostname.lower().rstrip(".")
    if hostname == "localhost" or hostname.endswith((".localhost", ".local")):
        raise UnsafeWebhookDestination("Local webhook destinations are not allowed")

    try:
        addresses = [ipaddress.ip_address(hostname)]
    except ValueError:
        try:
            resolved = socket.getaddrinfo(
                hostname, parsed.port or (443 if parsed.scheme == "https" else 80)
            )
        except socket.gaierror as exc:
            raise UnsafeWebhookDestination(
                f"Webhook host could not be resolved: {hostname}"
            ) from exc
        addresses = [
            ipaddress.ip_address(item[4][0])
            for item in resolved
        ]
    if not addresses or any(not address.is_global for address in addresses):
        raise UnsafeWebhookDestination(
            "Webhook host must resolve only to globally routable IP addresses"
        )
