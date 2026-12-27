"""Offcut studio server: link imports (yt-dlp), media conversion (ffmpeg), stem splitting (Demucs)."""
import json, os, re, secrets, shutil, subprocess, tempfile, threading, time, uuid
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse

import numpy as np
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from linkcode import new_code

WEB = Path(__file__).resolve().parent.parent / "web"
WORK = Path(os.environ.get("OFFCUT_WORK", Path(tempfile.gettempdir()) / "offcut-work"))
WORK.mkdir(parents=True, exist_ok=True)
MAX_SECONDS = int(os.environ.get("OFFCUT_MAX_MINUTES", 60)) * 60
MAX_UPLOAD = int(os.environ.get("OFFCUT_MAX_UPLOAD_MB", 800)) * 1024 * 1024
MAX_STEM_SECONDS = 12 * 60
KEEP_SECONDS = 6 * 3600
# Only these sites are fetched, so the server can't be used to probe your home network.
SITES = [s.strip().lower() for s in os.environ.get(
    "OFFCUT_SITES",
    "youtube.com,youtu.be,tiktok.com,instagram.com,soundcloud.com,x.com,twitter.com,"
    "facebook.com,fb.watch,vimeo.com,reddit.com,twitch.tv,bandcamp.com,dailymotion.com",
).split(",") if s.strip()]
COOKIES = os.environ.get("OFFCUT_COOKIES")  # optional cookies.txt for sites that ask you to sign in
STEMS = ["vocals", "drums", "bass", "guitar", "piano", "other"]
ID = re.compile(r"^[0-9a-f]{32}$")

app = FastAPI(title="Offcut")
# If the app itself is hosted elsewhere, name its address here so it may use this server.
ORIGINS = [o.strip().rstrip("/") for o in os.environ.get("OFFCUT_APP", "").split(",") if o.strip()]
# Nobody can use this server without the code it shows when it starts. A phone swaps the code for a key.
CODE = os.environ.get("OFFCUT_CODE") or new_code()
if not os.environ.get("OFFCUT_CODE"):
    print(f"Offcut code: {CODE}", flush=True)
keys: set[str] = set()
misses: deque[float] = deque()


def linked(request: Request) -> bool:
    key = request.headers.get("authorization", "").removeprefix("Bearer ")
    if not key and re.fullmatch(r"/api/media/[0-9a-f]{32}/preview", request.url.path):
        key = request.query_params.get("key", "")  # video players can't send headers
    return key in keys


@app.middleware("http")
async def guard(request: Request, call_next):
    p = request.url.path
    if p.startswith("/api/") and p not in ("/api/health", "/api/link") and not linked(request):
        return JSONResponse({"error": "Your studio server needs its code again. Tap the palette button, then Link a server."}, 401)
    return await call_next(request)


if ORIGINS:  # added after the guard, so its refusals can be read by the hosted app too
    app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST"], allow_headers=["content-type", "authorization"])
jobs: dict[str, dict] = {}
media_pool = ThreadPoolExecutor(3)
stem_pool = ThreadPoolExecutor(1)  # one song at a time; the model uses every core


class Friendly(Exception):
    """An error whose text is safe and useful to show in the app."""


def cleanup():
    now = time.time()
    for d in WORK.iterdir():
        if d.is_dir() and ID.match(d.name) and now - d.stat().st_mtime > KEEP_SECONDS:
            shutil.rmtree(d, ignore_errors=True)
            jobs.pop(d.name, None)


def start(pool, fn, *args) -> dict:
    cleanup()
    jid = uuid.uuid4().hex
    (WORK / jid).mkdir(exist_ok=True)
    return launch(pool, jid, fn, *args)


def launch(pool, jid, fn, *args) -> dict:
    job = jobs[jid] = {"id": jid, "state": "working", "stage": "Waiting", "progress": 0.0}

    def run():
        try:
            job["result"] = fn(job, WORK / jid, *args)
            job.update(state="done", progress=1.0)
        except Friendly as e:
            job.update(state="error", error=str(e))
        except Exception as e:  # noqa: BLE001 - reported to the app, details in the log
            print(f"[{jid}] {type(e).__name__}: {e}")
            job.update(state="error", error="Something went wrong on the studio server. Its log has the details.")

    pool.submit(run)
    return job


def ff(*args):
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *map(str, args)], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr[-800:])


def probe(path) -> dict:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(path)],
                       capture_output=True, text=True)
    if r.returncode:
        raise Friendly("That file isn't a video or audio file this can read.")
    return json.loads(r.stdout)


def prepare(job, d: Path, src: Path, title: str) -> dict:
    """Turn any media file into audio.flac + peaks + a streamable preview."""
    job.update(stage="Reading the sound", progress=0.8)
    info = probe(src)
    streams = info.get("streams", [])
    if not any(s["codec_type"] == "audio" for s in streams):
        raise Friendly("That video has no sound in it.")
    if float(info["format"].get("duration") or 0) > MAX_SECONDS:
        raise Friendly(f"That's longer than {MAX_SECONDS // 60} minutes. Try a shorter one.")
    ff("-i", src, "-vn", "-ac", 2, "-ar", 44100, "-c:a", "flac", "-sample_fmt", "s16", d / "audio.flac")
    dur = float(probe(d / "audio.flac")["format"]["duration"])

    # Peaks at 100 a second, streamed so an hour-long video doesn't fill memory.
    p = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-i", str(d / "audio.flac"), "-ac", "1", "-ar", "8000",
                          "-f", "s16le", "-"], stdout=subprocess.PIPE)
    peaks = []
    while chunk := p.stdout.read(160 * 1000):
        a = np.abs(np.frombuffer(chunk[: len(chunk) // 2 * 2], np.int16).astype(np.int32))
        a = np.pad(a, (0, -len(a) % 80)).reshape(-1, 80).max(1)
        peaks.append(np.minimum(a >> 7, 255))
    p.wait()
    (d / "peaks.json").write_text(json.dumps(np.concatenate(peaks).tolist() if peaks else []))

    job.update(stage="Getting the preview ready", progress=0.92)
    video = next((s for s in streams if s["codec_type"] == "video" and not s.get("disposition", {}).get("attached_pic")), None)
    if video:
        copy = video["codec_name"] == "h264" and video.get("pix_fmt") == "yuv420p"
        vc = ["-c:v", "copy"] if copy else ["-vf", "scale=-2:'min(360,ih)'", "-c:v", "libx264", "-preset", "ultrafast",
                                          "-crf", "30", "-pix_fmt", "yuv420p"]
        ff("-i", src, "-map", "0:v:0", "-map", "0:a:0", *vc, "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
           d / "preview.mp4")
    else:
        ff("-i", d / "audio.flac", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", d / "preview.m4a")
    src.unlink(missing_ok=True)
    return {"id": d.name, "title": title, "duration": dur, "video": bool(video)}


def allowed(url: str) -> bool:
    u = urlparse(url)
    host = (u.hostname or "").lower()
    return u.scheme in ("http", "https") and any(host == s or host.endswith("." + s) for s in SITES)


def fetch_link(job, d: Path, url: str) -> dict:
    import yt_dlp

    job.update(stage="Finding the video", progress=0.03)

    def hook(s):
        if s["status"] == "downloading":
            total = s.get("total_bytes") or s.get("total_bytes_estimate")
            if total:
                job.update(stage="Downloading", progress=0.05 + 0.7 * s["downloaded_bytes"] / total)

    def too_long(info, *, incomplete):
        if info.get("is_live"):
            raise Friendly("That's a live stream. Wait until it has finished.")
        if (info.get("duration") or 0) > MAX_SECONDS:
            raise Friendly(f"That's longer than {MAX_SECONDS // 60} minutes. Try a shorter one.")

    opts = {
        "format": "bv*[height<=480][vcodec^=avc]+ba[ext=m4a]/bv*[height<=480]+ba/b[height<=480]/b/ba",
        "outtmpl": str(d / "source.%(ext)s"), "merge_output_format": "mkv",
        "noplaylist": True, "playlist_items": "1", "quiet": True, "no_warnings": True, "noprogress": True,
        "progress_hooks": [hook], "match_filter": too_long, "max_filesize": MAX_UPLOAD,
        "js_runtimes": {"deno": {}, "node": {}}, "allowed_extractors": ["default", "-generic"],
    }
    if COOKIES:
        opts["cookiefile"] = COOKIES
    try:
        with yt_dlp.YoutubeDL(opts) as y:
            info = y.extract_info(url)
    except yt_dlp.utils.DownloadError as e:
        msg = str(e)
        print(f"[{d.name}] {msg}")
        cause = e.exc_info[1] if e.exc_info else None
        if isinstance(cause, Friendly):
            raise cause
        low = msg.lower()
        if "not a bot" in low or "sign in" in low or "login" in low or "cookies" in low:
            raise Friendly("The site wants a sign-in before it will hand this over. See “Sites that ask you to sign in” in the README.")
        if "private" in low:
            raise Friendly("That video is private.")
        if "unavailable" in low or "removed" in low or "404" in low:
            raise Friendly("That video isn't available any more.")
        if "resolve" in low or "connect" in low or "timed out" in low or "tunnel" in low:
            raise Friendly("The studio server couldn't reach that site. Check its internet connection.")
        raise Friendly("Couldn't get that video. If other links fail too, update yt-dlp (see the README).")
    if info and info.get("entries"):
        info = next(iter(info["entries"]), None)
    src = next((f for f in d.glob("source.*") if f.suffix != ".part"), None)
    if not info or not src:
        raise Friendly("No video or sound was found at that link.")
    return prepare(job, d, src, info.get("title") or "Imported sound")


_model = None
_model_lock = threading.Lock()


def get_model():
    global _model
    with _model_lock:
        if _model is None:
            from demucs import pretrained as pre
            from demucs.repo import BagOnlyRepo, RemoteRepo
            try:  # Meta's own copy: one 55 MB file, checked against its hash
                repo = RemoteRepo(pre._parse_remote_files(pre.REMOTE_ROOT / "files.txt"))
                _model = BagOnlyRepo(pre.REMOTE_ROOT, repo).get_model("htdemucs_6s")
            except Exception as e:  # noqa: BLE001
                print(f"Trying the other model source: {e}")
                _model = pre.get_model("htdemucs_6s")
            _model.eval()
        return _model


def split_stems(job, d: Path) -> dict:
    import soundfile as sf
    import torch
    from demucs.apply import apply_model

    job.update(stage="Waking up the splitter (the first time downloads the model)", progress=0.02)
    try:
        ff("-i", d / "in.upload", "-vn", "-ac", 2, "-ar", 44100, "-c:a", "pcm_f32le", "-t", MAX_STEM_SECONDS, d / "in.wav")
    except RuntimeError:
        raise Friendly("That sound couldn't be read.")
    (d / "in.upload").unlink(missing_ok=True)
    try:
        model = get_model()
    except Exception as e:  # noqa: BLE001
        print(f"[{d.name}] model load failed: {e}")
        raise Friendly("The splitting model couldn't be downloaded. Check the studio server's internet connection.")

    data, sr = sf.read(d / "in.wav", dtype="float32", always_2d=True)
    n = len(data)
    wav = torch.from_numpy(data.T.copy())
    ref = wav.mean(0)
    mean, std = ref.mean(), ref.std() + 1e-8
    device = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
    job.update(stage="Listening for each part", progress=0.08)

    def tick(info):
        if info.get("state") == "end":
            job["progress"] = max(job["progress"], 0.08 + 0.84 * min(1, info.get("segment_offset", 0) / max(1, n)))

    with torch.no_grad():
        out = apply_model(model, ((wav - mean) / std)[None], device=device, shifts=0, split=True, overlap=0.2,
                          callback=tick)[0]
    out = (out * std + mean).cpu().numpy()
    job.update(stage="Packing up the parts", progress=0.94)
    levels = {}
    for name, y in zip(model.sources, out):
        levels[name] = float(np.sqrt(np.mean(y ** 2)))
        sf.write(d / f"{name}.flac", np.clip(y.T, -1, 1), sr, subtype="PCM_16")
    (d / "in.wav").unlink(missing_ok=True)
    return {"id": d.name, "levels": levels}


async def receive(request: Request, dest: Path):
    size = 0
    with open(dest, "wb") as f:
        async for chunk in request.stream():
            size += len(chunk)
            if size > MAX_UPLOAD:
                break
            f.write(chunk)
    if not 0 < size <= MAX_UPLOAD:
        shutil.rmtree(dest.parent, ignore_errors=True)
        raise HTTPException(413 if size else 400, "That file is too big." if size else "That file is empty.")


def new_dir() -> Path:
    cleanup()
    d = WORK / uuid.uuid4().hex
    d.mkdir()
    return d


def folder(mid: str) -> Path:
    if not ID.match(mid) or not (WORK / mid).is_dir():
        raise HTTPException(404, "That import has expired. Bring it in again.")
    return WORK / mid


class Link(BaseModel):
    url: str


@app.get("/api/health")
def health(request: Request):
    import importlib.util as u
    return {"app": "offcut", "linked": linked(request), "links": bool(u.find_spec("yt_dlp")), "stems": bool(u.find_spec("demucs"))}


class Code(BaseModel):
    code: str


@app.post("/api/link")
def link(body: Code):
    now = time.time()
    while misses and now - misses[0] > 60:
        misses.popleft()
    if len(misses) >= 10:
        raise HTTPException(429, "Too many wrong codes. Wait a minute, then try again.")
    tidy = lambda c: re.sub(r"[^A-Z0-9]", "", c.upper()).encode()  # noqa: E731
    if not secrets.compare_digest(tidy(body.code), tidy(CODE)):
        misses.append(now)
        raise HTTPException(403, "That code isn’t right. Check the window where the server is running.")
    key = secrets.token_urlsafe(32)
    keys.add(key)
    return {"key": key}


@app.post("/api/links")
def links(body: Link):
    m = re.search(r"https?://\S+", body.url)
    if not m or not allowed(m.group(0)):
        raise HTTPException(400, "Paste a full link from YouTube, TikTok, Instagram, SoundCloud or a similar site.")
    return start(media_pool, fetch_link, m.group(0))


@app.post("/api/upload")
async def upload(request: Request, name: str = "Imported sound"):
    d = new_dir()
    await receive(request, d / "source.bin")
    return launch(media_pool, d.name, lambda job, d: prepare(job, d, d / "source.bin", name))


@app.post("/api/stems")
async def stems(request: Request):
    d = new_dir()
    await receive(request, d / "in.upload")
    return launch(stem_pool, d.name, split_stems)


@app.get("/api/jobs/{jid}")
def job(jid: str):
    if jid not in jobs:
        raise HTTPException(404, "The studio server restarted. Please try again.")
    return jobs[jid]


@app.get("/api/media/{mid}/preview")
def preview(mid: str):
    d = folder(mid)
    for n, t in (("preview.mp4", "video/mp4"), ("preview.m4a", "audio/mp4")):
        if (d / n).exists():
            return FileResponse(d / n, media_type=t)
    raise HTTPException(404)


@app.get("/api/media/{mid}/peaks")
def peaks(mid: str):
    return FileResponse(folder(mid) / "peaks.json", media_type="application/json")


@app.get("/api/media/{mid}/cut")
def cut(mid: str, start: float, end: float):
    d = folder(mid)
    if not 0 <= start < end:
        raise HTTPException(400, "Pick a longer piece.")
    out = d / f"cut-{start:.3f}-{end:.3f}.flac"
    if not out.exists():
        tmp = d / f"tmp-{uuid.uuid4().hex}.flac"
        ff("-i", d / "audio.flac", "-af", f"atrim={start}:{end},asetpts=N/SR/TB", "-c:a", "flac", tmp)
        tmp.replace(out)
    return FileResponse(out, media_type="audio/flac")


@app.get("/api/stems/{mid}/{stem}")
def stem(mid: str, stem: str):
    if stem not in STEMS or not (folder(mid) / f"{stem}.flac").exists():
        raise HTTPException(404)
    return FileResponse(WORK / mid / f"{stem}.flac", media_type="audio/flac")


@app.exception_handler(HTTPException)
async def http_error(_, e: HTTPException):
    return JSONResponse({"error": str(e.detail)}, e.status_code)


@app.middleware("http")
async def fresh(request, call_next):
    r = await call_next(request)
    if not request.url.path.startswith("/api/"):
        r.headers["Cache-Control"] = "no-cache"
    return r


app.mount("/", StaticFiles(directory=WEB, html=True), name="web")
