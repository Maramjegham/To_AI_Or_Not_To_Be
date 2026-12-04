# Inspecteur Turing API — CPU image (Hugging Face Spaces, Render, Railway, VPS...)
FROM python:3.11-slim
WORKDIR /app
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt "transformers>=4.46" sentencepiece huggingface_hub
COPY . .
# Hugging Face Spaces runs containers as a non-root user and expects port 7860
RUN useradd -m app && mkdir -p /app/models && chown -R app /app
USER app
ENV PORT=7860 HF_HOME=/app/.cache USE_PERPLEXITY=0
EXPOSE 7860
CMD ["python", "run_server.py"]
