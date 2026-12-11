FROM python:3.11-slim

WORKDIR /app

# Install system dependencies for Scrapling/Playwright/Chromium
RUN apt-get update && apt-get install -y \
    wget \
    curl \
    ca-certificates \
    libglib2.0-0 \
    libnss3 \
    libnspr4 \
    libdbus-1-3 \
    libatk1.0-0 \
    libatk-bridge2.0-0 \
    libcups2 \
    libdrm2 \
    libxkbcommon0 \
    libatspi2.0-0 \
    libx11-6 \
    libxcomposite1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxrandr2 \
    libgbm1 \
    libpango-1.0-0 \
    libcairo2 \
    libasound2 \
    fonts-liberation \
    && rm -rf /var/lib/apt/lists/*

# Copy and install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Install Playwright Chromium browser (CPU-only; deps already installed above)
RUN python -m playwright install chromium && \
    python -m playwright install-deps chromium 2>/dev/null || true

# Copy application code
COPY . .

# Expose the port Beam expects
EXPOSE 8000

# Run the FastAPI app
CMD ["python", "-m", "uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
