import os
import re
import logging
from datetime import datetime

from flask import Blueprint, request, current_app as app
from werkzeug.utils import secure_filename

from director.db import load_db
from director.handler import ChatHandler, SessionHandler, VideoDBHandler, ConfigHandler, SessionAccessError
from director.entrypoint.api.gate import current_owner

logger = logging.getLogger(__name__)

NOT_FOUND = ({"message": "Session not found."}, 404)


def _db():
    return load_db(os.getenv("SERVER_DB_TYPE", app.config["DB_TYPE"]))


def _owner_or_401():
    """The user the Netlify gate signed for. The gate already refused unsigned requests; this is a second check."""
    owner = current_owner()
    if not owner:
        return None, ({"error": "DIRECTOR_GATE", "message": "Director is only reachable through SmartVideo."}, 401)
    return owner, None


agent_bp = Blueprint("agent", __name__, url_prefix="/agent")
session_bp = Blueprint("session", __name__, url_prefix="/session")
videodb_bp = Blueprint("videodb", __name__, url_prefix="/videodb")
config_bp = Blueprint("config", __name__, url_prefix="/config")
render_bp = Blueprint("render", __name__, url_prefix="/api/render")


_RENDER_AGENT_WHITELIST = {
    "subtitle",
    "scenes",
    "highlight_reel",
    "voiceover",
    "dubbing",
    "social",
}


@agent_bp.route("/", methods=["GET", "POST"], strict_slashes=False)
def agent():
    """
    Handle the agent request
    """
    owner, denied = _owner_or_401()
    if denied:
        return denied
    chat_handler = ChatHandler(db=_db())
    if request.method == "POST":
        payload = request.get_json(silent=True) or {}
        try:
            message = payload.get("message") or payload.get("command") or payload
            if not isinstance(message, dict):
                message = {"text": str(message)}
            message.setdefault("session_id", str(datetime.now().timestamp()))
            message.setdefault("conv_id", str(datetime.now().timestamp()))
            chat_handler.chat(message, owner_id=owner)
            session_handler = SessionHandler(db=_db(), owner_id=owner)
            session = session_handler.get_session(message["session_id"])
            conversations = session_handler.get_conversations(message["session_id"]) if session else []
            return {"status": "ok", "session": session, "conversations": conversations}
        except SessionAccessError:
            return NOT_FOUND
        except Exception as e:
            return {"status": "error", "message": str(e)}, 200
    return chat_handler.agents_list()


@session_bp.route("/", methods=["GET"], strict_slashes=False)
def get_sessions():
    """
    Get the caller's sessions (never anyone else's)
    """
    owner, denied = _owner_or_401()
    if denied:
        return denied
    session_handler = SessionHandler(db=_db(), owner_id=owner)
    return session_handler.get_sessions()


@session_bp.route("/<session_id>", methods=["GET", "DELETE"])
def get_session(session_id):
    """
    Get or delete the session details
    """
    if not session_id:
        return {"message": f"Please provide {session_id}."}, 400

    owner, denied = _owner_or_401()
    if denied:
        return denied
    session_handler = SessionHandler(db=_db(), owner_id=owner)
    session = session_handler.get_session(session_id)
    if not session:
        # Someone else's session (or one from before owners existed) is "not found", not "forbidden".
        return NOT_FOUND

    if request.method == "GET":
        return session
    elif request.method == "DELETE":
        success, failed_components = session_handler.delete_session(session_id)
        if success:
            return {"message": "Session deleted successfully."}, 200
        else:
            return {
                "message": f"Failed to delete the entry for following components: {', '.join(failed_components)}"
            }, 500


@videodb_bp.route("/collection", defaults={"collection_id": None}, methods=["GET"])
@videodb_bp.route("/collection/<collection_id>", methods=["GET"])
def get_collection_or_all(collection_id):
    """Get a collection by ID or all collections."""
    videodb = VideoDBHandler(collection_id)
    if collection_id:
        return videodb.get_collection()
    else:
        return videodb.get_collections()


@videodb_bp.route("/collection", methods=["POST"])
def create_collection():
    try:
        data = request.get_json()

        if not data or not data.get("name"):
            return {"message": "Collection name is required"}, 400

        if not data.get("description"):
            return {"message": "Collection description is required"}, 400

        collection_name = data["name"]
        description = data["description"]

        videodb = VideoDBHandler()
        result = videodb.create_collection(collection_name, description)

        if result.get("success"):
            return {"message": "Collection created successfully", "data": result}, 201
        else:
            return {
                "message": "Failed to create collection",
                "error": result.get("error"),
            }, 400
    except Exception as e:
        return {"message": str(e)}, 500


@videodb_bp.route("/collection/<collection_id>", methods=["DELETE"])
def delete_collection(collection_id):
    try:
        if not collection_id:
            return {"message": "Collection ID is required"}, 400

        videodb = VideoDBHandler(collection_id)
        result = videodb.delete_collection()
        return result, 200
    except Exception as e:
        return {"message": str(e)}, 500


@videodb_bp.route(
    "/collection/<collection_id>/video", defaults={"video_id": None}, methods=["GET"]
)
@videodb_bp.route("/collection/<collection_id>/video/<video_id>", methods=["GET"])
def get_video_or_all(collection_id, video_id):
    """Get a video by ID or all videos in a collection."""
    videodb = VideoDBHandler(collection_id)
    if video_id:
        return videodb.get_video(video_id)
    else:
        return videodb.get_videos()
    
@videodb_bp.route(
    "/collection/<collection_id>/audio", defaults={"audio_id": None}, methods=["GET"]
)
@videodb_bp.route("/collection/<collection_id>/audio/<audio_id>", methods=["GET"])
def get_audio_or_all(collection_id, audio_id, **kwargs):
    """Get a video by ID or all videos in a collection."""
    videodb = VideoDBHandler(collection_id)
    if audio_id:
        return videodb.get_audio(audio_id)
    else:
        return videodb.get_audios()


@videodb_bp.route(
    "/collection/<collection_id>/image", defaults={"image_id": None}, methods=["GET"]
)
@videodb_bp.route("/collection/<collection_id>/image/<image_id>", methods=["GET"])
def get_image_or_all(collection_id, image_id, **kwargs):
    """Get a video by ID or all videos in a collection."""
    videodb = VideoDBHandler(collection_id)
    if image_id:
        return videodb.get_image(image_id)
    else:
        return videodb.get_images()



@videodb_bp.route("/collection/<collection_id>/video/<video_id>", methods=["DELETE"])
def delete_video(collection_id, video_id):
    """Delete a video by ID from a specific collection."""
    try:
        if not video_id:
            return {"message": "Video ID is required"}, 400
        videodb = VideoDBHandler(collection_id)
        result = videodb.delete_video(video_id)
        return result, 200
    except Exception as e:
        return {"message": str(e)}, 500


@videodb_bp.route("/collection/<collection_id>/audio/<audio_id>", methods=["DELETE"])
def delete_audio(collection_id, audio_id):
    """Delete a audio by ID from a specific collection."""
    try:
        if not audio_id:
            return {"message": "Video ID is required"}, 400
        videodb = VideoDBHandler(collection_id)
        result = videodb.delete_audio(audio_id)
        return result, 200
    except Exception as e:
        return {"message": str(e)}, 500


@videodb_bp.route("/collection/<collection_id>/image/<image_id>", methods=["DELETE"])
def delete_image(collection_id, image_id):
    """Delete a image by ID from a specific collection."""
    try:
        if not image_id:
            return {"message": "Video ID is required"}, 400
        videodb = VideoDBHandler(collection_id)
        result = videodb.delete_image(image_id)
        return result, 200
    except Exception as e:
        return {"message": str(e)}, 500


@videodb_bp.route(
    "/collection/<collection_id>/image/<image_id>/generate_url", methods=["GET"]
)
def generate_image_url(collection_id, image_id):
    try:
        if not collection_id:
            return {"message": "Collection ID is required"}, 400

        if not image_id:
            return {"message": "Image ID is required"}, 400

        videodb = VideoDBHandler(collection_id)
        result = videodb.generate_image_url(image_id)
        return result, 200
    except Exception as e:
        return {"message": str(e)}, 500

@videodb_bp.route(
    "/collection/<collection_id>/audio/<audio_id>/generate_url", methods=["GET"]
)
def generate_audio_url(collection_id, audio_id):
    try:
        if not collection_id:
            return {"message": "Collection ID is required"}, 400

        if not audio_id:
            return {"message": "Audio ID is required"}, 400

        videodb = VideoDBHandler(collection_id)
        result = videodb.generate_audio_url(audio_id)
        return result, 200
    except Exception as e:
        return {"message": str(e)}, 500

@videodb_bp.route("/collection/<collection_id>/upload", methods=["POST"])
def upload_video(collection_id):
    """Upload a video to a collection."""
    try:
        videodb = VideoDBHandler(collection_id)

        if "file" in request.files:
            file = request.files["file"]
            file_bytes = file.read()
            safe_filename = secure_filename(file.filename)
            if not safe_filename:
                return {"message": "Invalid filename"}, 400
            file_name = os.path.splitext(safe_filename)[0]
            media_type = file.content_type.split("/")[0]
            return videodb.upload(
                source=file_bytes,
                source_type="file",
                media_type=media_type,
                name=file_name,
            )
        elif "source" in request.json:
            source = request.json["source"]
            source_type = request.json["source_type"]
            return videodb.upload(source=source, source_type=source_type)
        else:
            return {"message": "No valid source provided"}, 400
    except Exception as e:
        return {"message": str(e)}, 500


@config_bp.route("/check", methods=["GET"])
def config_check():
    config_handler = ConfigHandler()
    return config_handler.check()


# Compatibility routes for videoagent-backend bridge calls.
# The frontend/videoagent-backend expects these paths when
# AGENT_ACTIONS_URL points at the Director backend.
from flask import Blueprint

bridge_bp = Blueprint("bridge", __name__)


@bridge_bp.route("/api/agents/agent/<action>", methods=["POST"])
def agent_action_proxy(action):
    owner, denied = _owner_or_401()
    if denied:
        return denied
    payload = request.get_json(silent=True) or {}
    try:
        chat_handler = ChatHandler(db=_db())
        message = payload.get("message") or payload.get("command") or action
        if not isinstance(message, dict):
            message = {"text": str(message)}
        message.setdefault("session_id", str(datetime.now().timestamp()))
        message.setdefault("conv_id", str(datetime.now().timestamp()))
        chat_handler.chat(message, owner_id=owner)

        session_handler = SessionHandler(db=_db(), owner_id=owner)
        session = session_handler.get_session(message["session_id"])
        conversations = session_handler.get_conversations(message["session_id"]) if session else []

        return {
            "status": "ok",
            "action": action,
            "result": {
                "session": session,
                "conversations": conversations,
            },
        }
    except SessionAccessError:
        return NOT_FOUND
    except Exception as e:
        return {"status": "error", "action": action, "message": str(e)}, 200


@bridge_bp.route("/videoagent/workflow", methods=["POST"])
def videoagent_workflow():
    payload = request.get_json(silent=True) or {}
    return {
        "status": "ok",
        "workflow": payload.get("steps", []),
        "command": payload.get("command"),
        "result": "workflow received by Director backend",
    }


@render_bp.route("/agent/<agent_name>", methods=["POST"])
def render_agent(agent_name):
    """Deterministic direct agent execution for Render Studio finishing ops.

    Request body:
        {
            "session_id": "...",
            "conv_id": "...",
            "collection_id": "...",
            "video_id": "...",
            "params": { ... }
        }

    Returns normalized agent result or validation error.
    """
    if not agent_name or not re.fullmatch(r"[a-z0-9_]+", agent_name):
        return {"status": "error", "error": "Invalid agent name"}, 400

    if agent_name not in _RENDER_AGENT_WHITELIST:
        return {
            "status": "error",
            "error": f"Agent '{agent_name}' is not allowed for direct render execution",
            "allowed_agents": sorted(_RENDER_AGENT_WHITELIST),
        }, 400

    owner, denied = _owner_or_401()
    if denied:
        return denied
    payload = request.get_json(silent=True) or {}
    params = payload.get("params") or {}
    if not isinstance(params, dict):
        return {"status": "error", "error": "params must be a JSON object"}, 400

    collection_id = payload.get("collection_id")
    video_id = payload.get("video_id")
    if not collection_id or not video_id:
        return {"status": "error", "error": "collection_id and video_id are required"}, 400

    try:
        chat_handler = ChatHandler(
            db=load_db(os.getenv("SERVER_DB_TYPE", app.config["DB_TYPE"]))
        )
        agent_params = {
            "session_id": payload.get("session_id"),
            "conv_id": payload.get("conv_id"),
            "collection_id": collection_id,
            "video_id": video_id,
            **params,
        }
        result = chat_handler.execute_agent(agent_name, agent_params, owner_id=owner)
        return result, 200
    except SessionAccessError:
        return NOT_FOUND
    except ValueError as e:
        return {"status": "error", "error": str(e)}, 400
    except Exception as e:
        logger.exception(f"Direct agent execution failed: {e}")
        return {"status": "error", "error": str(e)}, 500


health_bp = Blueprint("health", __name__)


@health_bp.route("/health", methods=["GET"])
def health():
    """Liveness only, and open (Beam probes it). It touches no database, so it never wakes director-db, and reveals no
    configuration; the signed /config/check does that."""
    return {"status": "ok", "timestamp": datetime.now().isoformat()}
