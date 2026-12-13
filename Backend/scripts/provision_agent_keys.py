"""Issue one-time API keys for existing agents that do not have credentials."""

import json

from sqlalchemy import select

from app.database import Base, SessionLocal, engine
from app.models import Agent, AgentCredential
from app.security.agent_auth import issue_agent_api_key


def main() -> None:
    Base.metadata.create_all(bind=engine)
    issued: list[dict[str, str]] = []
    with SessionLocal.begin() as db:
        agents = db.scalars(
            select(Agent)
            .outerjoin(AgentCredential, AgentCredential.agent_id == Agent.id)
            .where(AgentCredential.id.is_(None))
            .order_by(Agent.company_name)
        )
        for agent in agents:
            issued.append(
                {
                    "agent_id": str(agent.id),
                    "company_name": agent.company_name,
                    "api_key": issue_agent_api_key(db, agent),
                }
            )

    if issued:
        print(json.dumps(issued, indent=2))
        print("Save these one-time keys securely; they cannot be retrieved later.")
    else:
        print("All existing agents already have API credentials.")


if __name__ == "__main__":
    main()
