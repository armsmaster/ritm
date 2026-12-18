FROM python:3.13-slim AS speech
ADD --checksum=sha256:961d5ff98a17f4aa6de69864d0aa71fa5bac682301d2b5d17a3f24c5c99a46d4 https://alphacephei.com/vosk/models/vosk-model-small-ru-0.22.zip /tmp/ru.zip
RUN python -m zipfile -e /tmp/ru.zip /opt/

FROM python:3.13-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY --from=speech /opt/vosk-model-small-ru-0.22 /opt/speech
COPY *.py *.sql ./
USER 65534
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--no-proxy-headers"]
