import hashlib
import secrets
from hmac import compare_digest

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Agent, AgentCredential

_bearer_scheme = HTTPBearer(auto_error=False)


def issue_agent_api_key(db: Session, agent: Agent) -> str:
    api_key = secrets.token_urlsafe(32)
    credential = AgentCredential(
        agent=agent,
        key_hash=hashlib.sha256(api_key.encode("utf-8")).hexdigest(),
    )
    db.add(credential)
    return api_key


def rotate_agent_api_key(agent: Agent) -> str:
    if agent.credential is None:
        raise ValueError("Agent does not have a credential to rotate")
    api_key = secrets.token_urlsafe(32)
    agent.credential.key_hash = hashlib.sha256(api_key.encode("utf-8")).hexdigest()
    return api_key


def get_authenticated_agent(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> Agent:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Agent API key required",
            headers={"WWW-Authenticate": "Bearer"},
        )

    key_hash = hashlib.sha256(credentials.credentials.encode("utf-8")).hexdigest()
    credential = db.scalar(
        select(AgentCredential).where(AgentCredential.key_hash == key_hash)
    )
    if credential is None or not compare_digest(credential.key_hash, key_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid agent API key",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not credential.agent.is_active:
        raise HTTPException(status_code=403, detail="Inactive agents cannot act")
    return credential.agent


def require_agent_identity(authenticated_agent: Agent, requested_agent_id) -> None:
    if authenticated_agent.id != requested_agent_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="API key does not belong to the requested agent",
        )
