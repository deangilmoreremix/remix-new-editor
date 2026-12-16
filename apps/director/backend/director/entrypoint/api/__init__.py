"""
Initialize the app

Create an application factory function, which will be used to create a new app instance.

docs: https://flask.palletsprojects.com/en/2.3.x/patterns/appfactories/
"""

from flask_cors import CORS
from flask import Flask
from flask_socketio import SocketIO
from logging.config import dictConfig

from director.entrypoint.api.routes import agent_bp, session_bp, videodb_bp, config_bp, render_bp, bridge_bp, health_bp
from director.entrypoint.api.socket_io import ChatNamespace
from director.entrypoint.api.gate import DirectorGate, gate_settings

from dotenv import load_dotenv

load_dotenv()

socketio = SocketIO()


def create_app(app_config: object):
    """
    Create a Flask app using the app factory pattern.

    :param app_config: The configuration object to use.
    :return: A Flask app.
    """
    app = Flask(__name__)

    # Set the app config
    app.config.from_object(app_config)
    app.config.from_prefixed_env(app_config.ENV_PREFIX)
    CORS(app)

    # Init the socketio and attach it to the app
    # Socket.IO logs every packet (message bodies included) when its loggers are on, so only in debug.
    socketio.init_app(
        app,
        cors_allowed_origins="*",
        logger=bool(app.config["DEBUG"]),
        engineio_logger=bool(app.config["DEBUG"]),
        reconnection=False if app.config["DEBUG"] else True,
    )
    app.socketio = socketio

    # Only requests signed by the host app's Netlify gate get past this (Flask routes and Socket.IO alike); see gate.py.
    # It wraps the outermost WSGI app, so it runs before any route, blueprint or socket handler.
    secret, dev_open = gate_settings(app_config)
    app.wsgi_app = DirectorGate(app.wsgi_app, secret, dev_open=dev_open)

    # Set the logging config
    dictConfig(app.config["LOGGING_CONFIG"])

    with app.app_context():
        from director.entrypoint.api import errors

    # register blueprints
    app.register_blueprint(agent_bp)
    app.register_blueprint(session_bp)
    app.register_blueprint(videodb_bp)
    app.register_blueprint(config_bp)
    app.register_blueprint(render_bp)
    app.register_blueprint(bridge_bp)
    app.register_blueprint(health_bp)

    # register socket namespaces
    socketio.on_namespace(ChatNamespace("/chat"))

    return app
