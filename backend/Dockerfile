FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN useradd --create-home app \
    && mkdir -p uploads model_cache \
    && chown -R app:app uploads model_cache
USER app
ENV FASTEMBED_CACHE_PATH=/app/model_cache
# Download the model now so the first upload is quick.
RUN python -c "from services.embeddings import _get_model; _get_model()"

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.getenv('PORT', '8000') + '/health')"

CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
