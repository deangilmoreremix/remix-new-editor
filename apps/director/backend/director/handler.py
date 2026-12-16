import os
import logging
from datetime import datetime

from director.agents.frame import FrameAgent
from director.agents.summarize_video import SummarizeVideoAgent
from director.agents.download import DownloadAgent
from director.agents.pricing import PricingAgent
from director.agents.upload import UploadAgent
from director.agents.search import SearchAgent
from director.agents.prompt_clip import PromptClipAgent
from director.agents.index import IndexAgent
from director.agents.censor import CensorAgent
from director.agents.image_generation import ImageGenerationAgent
from director.agents.audio_generation import AudioGenerationAgent
from director.agents.video_generation import VideoGenerationAgent
from director.agents.stream_video import StreamVideoAgent
from director.agents.subtitle import SubtitleAgent
from director.agents.slack_agent import SlackAgent
from director.agents.editing import EditingAgent
from director.agents.dubbing import DubbingAgent
from director.agents.text_to_movie import TextToMovieAgent
from director.agents.composio import ComposioAgent
from director.agents.transcription import TranscriptionAgent
from director.agents.comparison import ComparisonAgent
from director.agents.code_assistant import CodeAssistantAgent
from director.agents.web_search_agent import WebSearchAgent
from director.agents.clone_voice import CloneVoiceAgent
from director.agents.voice_replacement import VoiceReplacementAgent
from director.agents.highlight_reel import HighlightReelAgent
from director.agents.slide_extraction import SlideExtractionAgent
from director.agents.copyright_detection import CopyrightDetectionAgent
from director.agents.content_moderation import ContentModerationAgent
from director.agents.annual_recap import AnnualRecapAgent
from director.agents.lyric_video import LyricVideoAgent
from director.agents.word_counter import WordCounterAgent
from director.agents.branding import BrandingAgent
from director.agents.ad_insertion import AdInsertionAgent
from director.agents.thumbnail_agent import ThumbnailAgent
from director.agents.keyword_search_agent import KeywordSearchAgent
from director.agents.visual_search_agent import VisualSearchAgent
from director.agents.broll_agent import BRollAgent
from director.agents.voiceover_agent import VoiceoverAgent
from director.agents.audio_overlays_agent import AudioOverlaysAgent
from director.agents.color_agent import ColorAgent
from director.agents.social_agent import SocialAgent
from director.agents.preview_agent import PreviewAgent
from director.agents.compilation_agent import CompilationAgent
from director.agents.montage_agent import MontageAgent
from director.agents.story_agent import StoryAgent
from director.agents.compiler_agent import CompilerAgent
from director.agents.enhancer_agent import EnhancerAgent
from director.agents.meme_agent import MemeAgent
from director.agents.musicvideo_agent import MusicVideoAgent
from director.agents.trailer_agent import TrailerAgent
from director.agents.trailer_narration_agent import TrailerNarrationAgent
from director.agents.faceless_video_creator_agent import FacelessVideoCreatorAgent
from director.agents.ai_voiceovers_agent import AIVoiceoversAgent
from director.agents.kids_storyteller_agent import KidsStorytellerAgent
from director.agents.storyboarding_agent import StoryboardingAgent
from director.agents.ai_ad_films_agent import AIAdFilmsAgent
from director.agents.scenes_agent import ScenesAgent
from director.agents.stabilize_agent import StabilizeAgent
from director.agents.speed_agent import SpeedAgent
from director.agents.reverse_agent import ReverseAgent
from director.agents.output_formatting_agent import OutputFormattingAgent
from director.agents.sales_assistant_agent import SalesAssistantAgent


from director.core.session import Session, InputMessage, MsgStatus
from director.core.reasoning import ReasoningEngine
from director.db.base import BaseDB
from director.db import load_db
from director.tools.videodb_tool import VideoDBTool
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)


class SessionAccessError(PermissionError):
    """The session does not exist for this user (it belongs to someone else, or to nobody)."""


class ChatHandler:
    def __init__(self, db, **kwargs):
        self.db = db

        # Register the agents here
        self.agents = [
            SummarizeVideoAgent,
            UploadAgent,
            IndexAgent,
            SearchAgent,
            PromptClipAgent,
            FrameAgent,
            DownloadAgent,
            CloneVoiceAgent,
            CensorAgent,
            ImageGenerationAgent,
            AudioGenerationAgent,
            VideoGenerationAgent,
            StreamVideoAgent,
            SubtitleAgent,
            SlackAgent,
            EditingAgent,
            DubbingAgent,
            TranscriptionAgent,
            TextToMovieAgent,
            ComposioAgent,
            ComparisonAgent,
            CodeAssistantAgent,
            WebSearchAgent,
            VoiceReplacementAgent,
            PricingAgent,
            HighlightReelAgent,
            SlideExtractionAgent,
            CopyrightDetectionAgent,
            ContentModerationAgent,
            AnnualRecapAgent,
            LyricVideoAgent,
            WordCounterAgent,
            BrandingAgent,
            AdInsertionAgent,
            ThumbnailAgent,
            KeywordSearchAgent,
            VisualSearchAgent,
            BRollAgent,
            VoiceoverAgent,
            AudioOverlaysAgent,
            ColorAgent,
            SocialAgent,
            PreviewAgent,
            CompilationAgent,
            MontageAgent,
            StoryAgent,
            CompilerAgent,
            EnhancerAgent,
            MemeAgent,
            MusicVideoAgent,
            TrailerAgent,
            TrailerNarrationAgent,
            FacelessVideoCreatorAgent,
            AIVoiceoversAgent,
            KidsStorytellerAgent,
            StoryboardingAgent,
            AIAdFilmsAgent,
            ScenesAgent,
            StabilizeAgent,
            SpeedAgent,
            ReverseAgent,
            OutputFormattingAgent,
            SalesAssistantAgent,
        ]

    def add_videodb_state(self, session):
        from videodb import connect

        session.state["conn"] = connect(
            base_url=os.getenv("VIDEO_DB_BASE_URL", "https://api.videodb.io")
        )
        session.state["collection"] = session.state["conn"].get_collection(
            session.collection_id
        )
        if session.video_id:
            session.state["video"] = session.state["collection"].get_video(
                session.video_id
            )

    def agents_list(self):
        return [
            {
                "name": agent_instance.name,
                "description": agent_instance.agent_description,
            }
            for agent in self.agents
            for agent_instance in [agent(Session(db=self.db))]
        ]

    def claim_session(self, session):
        """Create the session for its owner, or check that the owner already owns it.

        Session ids come from the client, so a caller must never be able to write into (or read the reasoning context of)
        a session that belongs to someone else, or to a session from before owners existed (owner NULL).
        """
        if not session.owner_id:
            raise SessionAccessError("No verified user for this request.")
        session.create()  # INSERT ... DO NOTHING when the id exists
        exists, owner = self.db.get_session_owner(session.session_id)
        if not exists or owner != session.owner_id:
            raise SessionAccessError("Session not found.")

    def chat(self, message, owner_id: str = None):
        logger.info("ChatHandler input message for session %s", message.get("session_id"))

        # Fields the server sets itself: an owner the gate did not sign, the db handle, and msg_id (a client-chosen
        # msg_id would overwrite that row in another session, since conversations are keyed by msg_id alone).
        message = {k: v for k, v in message.items() if k not in {"owner_id", "db", "msg_id"}}
        session = Session(db=self.db, owner_id=owner_id, **message)
        self.claim_session(session)  # raises before anything is written or run for a session this user does not own
        input_message = InputMessage(db=self.db, **message)
        input_message.publish()

        try:
            self.add_videodb_state(session)
            agents = [agent(session=session) for agent in self.agents]
            agents_mapping = {agent.name: agent for agent in agents}

            res_eng = ReasoningEngine(input_message=input_message, session=session)
            if input_message.agents:
                for agent_name in input_message.agents:
                    res_eng.register_agents([agents_mapping[agent_name]])
            else:
                res_eng.register_agents(agents)

            res_eng.run()

        except Exception as e:
            session.output_message.update_status(MsgStatus.error)
            logger.exception(f"Error in chat handler: {e}")

    def execute_agent(self, agent_name: str, params: dict, owner_id: str = None):
        """Execute a single registered agent directly, bypassing the LLM reasoning layer.

        This is the deterministic path for programmatic Render Studio actions.
        It creates its own ephemeral session/conv IDs when not provided, runs the
        named agent with the supplied params, and returns a normalized dict.
        """
        if not agent_name:
            raise ValueError("agent_name is required")

        agents_mapping = {agent().agent_name: agent for agent in self.agents}
        if agent_name not in agents_mapping:
            raise ValueError(f"Unknown agent: {agent_name}")

        agent_cls = agents_mapping[agent_name]
        session = Session(
            db=self.db,
            session_id=params.get("session_id") or str(datetime.now().timestamp()),
            conv_id=params.get("conv_id") or str(datetime.now().timestamp()),
            collection_id=params.get("collection_id"),
            video_id=params.get("video_id"),
            owner_id=owner_id,
        )
        self.claim_session(session)
        self.add_videodb_state(session)

        agent_instance = agent_cls(session=session)
        agent_params = {k: v for k, v in params.items() if k not in {"session_id", "conv_id", "collection_id", "video_id"}}
        response = agent_instance.safe_call(**agent_params)

        video_url = None
        if response.data:
            video_url = response.data.get("stream_url") or response.data.get("videoUrl")

        normalized = {
            "status": response.status,
            "agent": agent_name,
            "sessionId": session.session_id,
            "conversationId": session.conv_id,
            "collectionId": session.collection_id,
            "videoId": session.video_id,
            "videoUrl": video_url,
            "scenes": response.data.get("scenes", []) if isinstance(response.data, dict) else [],
            "highlights": response.data.get("highlights", []) if isinstance(response.data, dict) else [],
            "subtitles": response.data.get("subtitles") if isinstance(response.data, dict) else None,
            "data": response.data or {},
            "error": response.message if response.status == AgentStatus.ERROR else None,
        }
        return normalized


class SessionHandler:
    """Session reads and deletes for one verified user: only that user's sessions are ever listed, read or deleted."""

    def __init__(self, db: BaseDB, owner_id: str = None, **kwargs):
        self.db = db
        self.owner_id = owner_id

    def get_sessions(self):
        session = Session(db=self.db, owner_id=self.owner_id)
        return session.get_all()

    def get_session(self, session_id):
        session = Session(db=self.db, session_id=session_id, owner_id=self.owner_id)
        return session.get()

    def get_conversations(self, session_id):
        if not self.get_session(session_id):
            return []
        return self.db.get_conversations(session_id)

    def delete_session(self, session_id):
        session = Session(db=self.db, session_id=session_id, owner_id=self.owner_id)
        return session.delete()


class VideoDBHandler:
    def __init__(self, collection_id="default"):
        self.videodb_tool = VideoDBTool(collection_id=collection_id)

    def upload(self, source, source_type="url", media_type="video", name=None):
        return self.videodb_tool.upload(source, source_type, media_type, name)

    def get_collection(self):
        """Get a collection by ID."""
        return self.videodb_tool.get_collection()

    def get_collections(self):
        """Get all collections."""
        return self.videodb_tool.get_collections()

    def create_collection(self, name, description=""):
        return self.videodb_tool.create_collection(name, description)

    def delete_collection(self):
        return self.videodb_tool.delete_collection()

    def get_video(self, video_id):
        """Get a video by ID."""
        return self.videodb_tool.get_video(video_id)

    def delete_video(self, video_id):
        """Delete a specific video by its ID."""
        return self.videodb_tool.delete_video(video_id)

    def delete_image(self, image_id):
        """Delete a specific image by its ID."""
        return self.videodb_tool.delete_image(image_id)

    def delete_audio(self, video_id):
        """Delete a specific audio by its ID."""
        return self.videodb_tool.delete_audio(video_id)

    def get_videos(self):
        """Get all videos in a collection."""
        return self.videodb_tool.get_videos()

    def get_audio(self, audio_id):
        """Get a audio by ID."""
        return self.videodb_tool.get_audio(audio_id)

    def get_audios(self):
        """Get all audios in a collection."""
        return self.videodb_tool.get_audios()

    def generate_audio_url(self, audio_id):
        return self.videodb_tool.generate_audio_url(audio_id=audio_id)

    def delete_audio(self, audio_id):
        return self.videodb_tool.delete_audio(audio_id)

    def get_image(self, image_id):
        """Get a image by ID."""
        return self.videodb_tool.get_image(image_id)

    def get_images(self):
        """Get all images in a collection."""
        return self.videodb_tool.get_images()

    def generate_image_url(self, image_id):
        return self.videodb_tool.generate_image_url(image_id=image_id)


class ConfigHandler:
    def check(self):
        """Check the configuration of the server."""
        videodb_configured = True if os.getenv("VIDEO_DB_API_KEY") else False

        db = load_db(os.getenv("SERVER_DB_TYPE", os.getenv("DB_TYPE", "sqlite")))
        db_configured = db.health_check()
        return {
            "videodb_configured": videodb_configured,
            "llm_configured": True,
            "db_configured": db_configured,
        }
