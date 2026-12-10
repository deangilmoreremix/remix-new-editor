from abc import ABC, abstractmethod


class BaseDB(ABC):
    """Interface for all databases. It provides a common interface for all databases to follow."""

    @abstractmethod
    def create_session(
        self, session_id: str, video_id: str = None, collection_id: str = None, owner_id: str = None
    ) -> None:
        """Create a new session owned by owner_id (does nothing if the session_id exists)."""
        pass

    @abstractmethod
    def get_session(self, session_id: str, owner_id: str = None) -> dict:
        """Get a session by session_id, only if owner_id owns it ({} otherwise, and always {} without an owner)."""
        pass

    @abstractmethod
    def get_session_owner(self, session_id: str) -> tuple:
        """(exists, owner_id) for a session_id, for the ownership check before a session is written to."""
        pass

    @abstractmethod
    def get_sessions(self, owner_id: str = None) -> list:
        """Get the sessions owner_id owns ([] without an owner)."""
        pass

    @abstractmethod
    def add_or_update_msg_to_conv() -> None:
        """Add a new message (input or output) to the conversation."""
        pass

    @abstractmethod
    def get_conversations(self, session_id: str) -> list:
        """Get all conversations for a given session."""
        pass

    @abstractmethod
    def get_context_messages(self, session_id: str) -> list:
        """Get context messages for a session."""
        pass

    @abstractmethod
    def add_or_update_context_msg(
        self, session_id: str, context_messages: list
    ) -> None:
        """Update context messages for a session."""
        pass

    @abstractmethod
    def health_check(self) -> bool:
        """Check if the database is healthy."""
        pass
