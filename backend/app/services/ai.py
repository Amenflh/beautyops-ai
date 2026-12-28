import json
from collections.abc import Iterator

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.agents import copilot
from app.core.config import get_settings
from app.core.db import utcnow
from app.core.errors import NotFound
from app.models import AIConversation, AIMessage, User


class AIService:
    """Conversations belong to one user. Nobody can read somebody else's."""

    def __init__(self, db: Session, user: User):
        self.db, self.user = db, user

    def conversations(self) -> list[AIConversation]:
        if get_settings().public_demo:  # visitors share one account and must not read each other
            return []
        stmt = select(AIConversation).where(AIConversation.user_id == self.user.id).order_by(AIConversation.updated_at.desc()).limit(50)
        return list(self.db.scalars(stmt))

    def conversation(self, id_: int) -> AIConversation:
        stmt = select(AIConversation).where(AIConversation.id == id_, AIConversation.user_id == self.user.id).options(selectinload(AIConversation.messages))
        found = self.db.scalars(stmt).one_or_none()
        if found is None:
            raise NotFound("Conversation not found.")
        return found

    def delete(self, id_: int) -> None:
        self.db.delete(self.conversation(id_))
        self.db.commit()

    def stream(self, question: str, conversation_id: int | None, provider: str | None) -> Iterator[dict]:
        if conversation_id:
            conversation = self.conversation(conversation_id)
        else:
            conversation = AIConversation(user_id=self.user.id, title=question[:80], messages=[])
            self.db.add(conversation)
        history = [{"role": m.role, "content": m.content} for m in conversation.messages]
        conversation.messages.append(AIMessage(role="user", content=question))
        self.db.commit()
        yield {"type": "conversation", "id": conversation.id, "title": conversation.title}
        for event in copilot.run(self.db, question, history, provider):
            if event["type"] == "final":
                message = AIMessage(role="assistant", content=event["payload"]["answer"], payload=json.loads(json.dumps(event["payload"], default=str)))
                conversation.messages.append(message)
                conversation.updated_at = utcnow()
                self.db.commit()
                event = {"type": "final", "conversation_id": conversation.id, "message_id": message.id, "payload": message.payload}
            yield event
