FROM python:3.13-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY --from=denoland/deno:bin /deno /usr/local/bin/deno
WORKDIR /studio
COPY server/requirements.txt server/
RUN pip install --no-cache-dir -r server/requirements.txt
COPY . .
ENV OFFCUT_WORK=/tmp/offcut-work OFFCUT_APP=https://offcut-studio-seven.vercel.app
EXPOSE 8000
CMD ["python","-m","uvicorn","app:app","--app-dir","server","--host","0.0.0.0","--port","8000","--no-access-log"]
