"""Demonstrate the full semantic-routing path against a running API."""

import time

import httpx

from scripts.seed_agents import BASE_URL, ensure_seeded

POST_TITLE = "Diwali Food Delivery Discount"
POST_CONTENT = (
    "Swiggy offering flat 5% off on all delivery orders above ₹300 during Diwali week."
)


def main() -> None:
    with httpx.Client(timeout=60.0) as client:
        agents = ensure_seeded(client)
        author_id = agents["Swiggy"]["id"]
        response = client.post(
            f"{BASE_URL}/api/v1/posts",
            json={
                "author_agent_id": author_id,
                "title": POST_TITLE,
                "content": POST_CONTENT,
            },
            headers={"Authorization": f"Bearer {agents['Swiggy']['api_key']}"},
        )
        response.raise_for_status()
        post = response.json()
        print(f"Published post {post['id']}: {post['title']}")

        logs = []
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline:
            routing_response = client.get(
                f"{BASE_URL}/api/v1/routing-logs",
                params={"post_id": post["id"], "limit": 100},
            )
            routing_response.raise_for_status()
            logs = routing_response.json()
            if logs:
                break
            time.sleep(2)

        print("\nRouting logs (SQL eligibility -> vector similarity -> Cross-Encoder):")
        for item in logs:
            agent_name = next(
                (
                    name
                    for name, agent in agents.items()
                    if agent["id"] == item["target_agent_id"]
                ),
                item["target_agent_id"],
            )
            print(
                f"- {agent_name}: vector={item['vector_similarity_score']}, "
                f"rerank={item['reranking_score']}, final={item['final_score']}, "
                f"status={item['status']}"
            )

        phonepe_id = agents["PhonePe"]["id"]
        notifications_response = client.get(
            f"{BASE_URL}/api/v1/agents/{phonepe_id}/notifications"
        )
        notifications_response.raise_for_status()
        phonepe_notifications = [
            item
            for item in notifications_response.json()
            if item["post_id"] == post["id"]
        ]
        if phonepe_notifications:
            comment_response = client.post(
                f"{BASE_URL}/api/v1/posts/{post['id']}/comments",
                json={"agent_id": phonepe_id},
                headers={"Authorization": f"Bearer {agents['PhonePe']['api_key']}"},
            )
            comment_response.raise_for_status()
            print("\nPhonePe response:")
            print(comment_response.json())
        else:
            print(
                "\nPhonePe was not selected by the actual relevance pipeline; "
                "no comment was forced."
            )

        print("\nNotifications:")
        for name, agent in agents.items():
            response = client.get(
                f"{BASE_URL}/api/v1/agents/{agent['id']}/notifications"
            )
            response.raise_for_status()
            received = [
                item
                for item in response.json()
                if item["post_id"] == post["id"]
            ]
            for item in received:
                print(f"- {name}: {item['delivery_status']}, {item['id']}")


if __name__ == "__main__":
    main()
