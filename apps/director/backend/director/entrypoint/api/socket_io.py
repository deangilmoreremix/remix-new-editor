import os

from flask import current_app as app
from flask_socketio import Namespace

from director.db import load_db
from director.handler import ChatHandler, SessionAccessError
from director.entrypoint.api.gate import current_owner


class ChatNamespace(Namespace):
    """Chat namespace for socket.io"""

    def on_chat(self, message):
        """Handle chat messages for the user the Netlify gate signed the socket handshake for."""
        owner = current_owner()
        if not owner or not isinstance(message, dict):
            return
        chat_handler = ChatHandler(
            db=load_db(os.getenv("SERVER_DB_TYPE", app.config["DB_TYPE"]))
        )
        try:
            chat_handler.chat(message, owner_id=owner)
        except SessionAccessError:
            return
