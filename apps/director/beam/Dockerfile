# VideoDB Director (Python/Flask + Socket.IO) on Beam. Build context: the repository root.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY apps/director/backend/requirements.txt apps/director/backend/pyproject.toml ./
COPY apps/director/backend/director ./director
RUN pip install --no-cache-dir -r requirements.txt
COPY apps/director/beam/serve.py /app/beam_serve.py
ENV PYTHONUNBUFFERED=1 SERVER_ENV=production DB_TYPE=sqlite SQLITE_DB_PATH=/data/director.db SERVER_HOST=0.0.0.0 SERVER_PORT=8000
EXPOSE 8000
