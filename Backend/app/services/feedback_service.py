import math

from sqlalchemy.orm import Session

from app.models import Agent, Notification, NotificationFeedback, Post, RoutingLog

FEEDBACK_VECTOR_LEARNING_RATE = 0.05


class FeedbackConflict(ValueError):
    pass


def record_feedback(
    db: Session, notification: Notification, agent: Agent, value: str
) -> NotificationFeedback:
    if db.query(NotificationFeedback).filter_by(notification_id=notification.id).first():
        raise FeedbackConflict("Feedback has already been submitted for this notification")

    post = db.get(Post, notification.post_id)
    if (
        post is None
        or post.embedding is None
        or agent.interest_embedding is None
    ):
        raise FeedbackConflict(
            "Feedback cannot update preferences because an embedding is missing"
        )
    if len(post.embedding) != len(agent.interest_embedding):
        raise FeedbackConflict("Post and agent embedding dimensions do not match")

    feedback = NotificationFeedback(
        notification_id=notification.id, agent_id=agent.id, value=value
    )
    db.add(feedback)
    direction = 1.0 if value == "engaged" else -1.0
    updated_embedding = [
        current + direction * FEEDBACK_VECTOR_LEARNING_RATE * post_value
        for current, post_value in zip(agent.interest_embedding, post.embedding)
    ]
    norm = math.sqrt(sum(component * component for component in updated_embedding))
    if norm == 0.0:
        raise FeedbackConflict("Feedback would produce an invalid preference vector")
    agent.interest_embedding = [component / norm for component in updated_embedding]
    if value == "engaged":
        agent.total_engaged += 1
        agent.routing_weight = min(1.25, agent.routing_weight + 0.05)
    else:
        agent.total_ignored += 1
        agent.routing_weight = max(0.5, agent.routing_weight - 0.1)

    routing_log = db.get(RoutingLog, notification.routing_log_id)
    if routing_log is not None:
        routing_log.status = value.upper()
    db.commit()
    db.refresh(feedback)
    return feedback
