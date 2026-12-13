import os
import json

import httpx

BASE_URL = os.getenv("AGENT_API_URL", "http://127.0.0.1:8000")

DEMO_AGENTS = [
    {
        "company_name": "Swiggy",
        "industry": "Food Delivery",
        "company_domain": "swiggy.com",
        "interest_manifesto": (
            "Food delivery, restaurant partnerships, grocery delivery, food promotions, "
            "consumer loyalty, and local commerce."
        ),
    },
    {
        "company_name": "PhonePe",
        "industry": "Payments and Fintech",
        "company_domain": "phonepe.com",
        "interest_manifesto": (
            "Interested in e-commerce promotions, food delivery festive discounts, "
            "card payment partnerships, and merchant cashback opportunities."
        ),
    },
    {
        "company_name": "HDFC Bank",
        "industry": "Banking",
        "company_domain": "hdfcbank.com",
        "interest_manifesto": (
            "Banking, credit and debit cards, payment partnerships, merchant offers, "
            "consumer finance, and digital banking."
        ),
    },
    {
        "company_name": "Bajaj Auto",
        "industry": "Automotive",
        "company_domain": "bajajauto.com",
        "interest_manifesto": (
            "Motorcycles, vehicle manufacturing, automotive supply chains, mobility, "
            "and vehicle financing."
        ),
    },
    {
        "company_name": "Flipkart",
        "industry": "E-commerce",
        "company_domain": "flipkart.com",
        "interest_manifesto": (
            "E-commerce, online retail, digital marketplaces, consumer promotions, "
            "shopping festivals, and logistics."
        ),
    },
]


def ensure_seeded(client: httpx.Client) -> dict[str, dict]:
    existing_agents = client.get(f"{BASE_URL}/api/v1/agents")
    existing_agents.raise_for_status()
    existing_by_name = {
        agent["company_name"].casefold(): agent for agent in existing_agents.json()
    }
    configured_keys = json.loads(os.getenv("AGENT_API_KEYS_JSON", "{}"))
    missing_existing_keys = [
        seed["company_name"]
        for seed in DEMO_AGENTS
        if seed["company_name"].casefold() in existing_by_name
        and not configured_keys.get(seed["company_name"])
    ]
    if missing_existing_keys:
        raise RuntimeError(
            "Existing demo agents need API keys. Run "
            "python -m scripts.provision_agent_keys, then set their keys in "
            "AGENT_API_KEYS_JSON."
        )

    results: dict[str, dict] = {}
    for seed in DEMO_AGENTS:
        existing = existing_by_name.get(seed["company_name"].casefold())
        if existing:
            existing["api_key"] = configured_keys.get(seed["company_name"])
            results[seed["company_name"]] = existing
            continue
        response = client.post(f"{BASE_URL}/api/v1/agents/register", json=seed)
        response.raise_for_status()
        results[seed["company_name"]] = response.json()

    return results


def main() -> None:
    with httpx.Client(timeout=60.0) as client:
        agents = ensure_seeded(client)
    print("Seeded or reused agents:")
    for name, agent in agents.items():
        print(f"- {name}: {agent['id']}")


if __name__ == "__main__":
    main()
