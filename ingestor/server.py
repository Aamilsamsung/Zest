"""Owner-approved YouTube imports only. No access-control bypass."""
import asyncio, hashlib, hmac, json, os, re, signal, tempfile, time, unicodedata
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from PIL import Image
from pydantic import BaseModel, ConfigDict, Field

MAX_JOBS = min(5, int(os.getenv("MAX_CONCURRENT_JOBS", "2")))
MAX_BYTES = int(os.getenv("MAX_FILE_SIZE_MB", "250")) * 1024**2
TIMEOUT = min(420, int(os.getenv("JOB_TIMEOUT_SECONDS", "420")))
Image.MAX_IMAGE_PIXELS = 20_000_000
VIDEO = re.compile(r"[A-Za-z0-9_-]{11}")
class Job(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    job_id: str = Field(pattern=r"^[A-Za-z0-9_-]{16,128}$")
    attempt_id: str = Field(pattern=r"^[A-Za-z0-9_-]{16,128}$")
    source_url: str = Field(min_length=1,max_length=2048)
    max_duration_s: int = Field(ge=1,le=7200)

class Rejected(Exception): pass
def canonical(source):
    u=urlparse(source)
    if u.scheme!="https" or u.username or u.password or u.port not in (None,443): raise Rejected("INVALID_SOURCE")
    if u.hostname=="youtu.be":
        v=u.path.strip("/")
    elif u.hostname in ("youtube.com","www.youtube.com","m.youtube.com","music.youtube.com") and u.path=="/watch":
        v=parse_qs(u.query).get("v",[""])[0]
    else: raise Rejected("INVALID_SOURCE")
    if not VIDEO.fullmatch(v): raise Rejected("INVALID_SOURCE")
    return v
def allowed():
    return {v.strip() for v in os.getenv("AUTHORIZED_VIDEO_IDS","").split(",") if VIDEO.fullmatch(v.strip())}
def source_url(v): return "https://www.youtube.com/watch?v="+v
def clean(v,d): return str(v or d).replace("\x00","")[:300]
def slug(v): return re.sub(r"[^a-z0-9_-]+","-",unicodedata.normalize("NFKD",v).encode("ascii","ignore").decode().lower()).strip("-_")[:100] or "untitled"
async def cmd(args,folder,deadline):
    safe={k:v for k,v in os.environ.items() if k in ("PATH","HOME","LANG","SSL_CERT_FILE","SSL_CERT_DIR")}
    p=await asyncio.create_subprocess_exec(*args,cwd=folder,env=safe,stdout=asyncio.subprocess.PIPE,stderr=asyncio.subprocess.DEVNULL,start_new_session=True)
    try:
        async def read():
            data=bytearray()
            while True:
                chunk=await p.stdout.read(65536)
                if not chunk: break
                data.extend(chunk)
                if len(data)>8*1024**2: raise Rejected("OUTPUT_LIMIT")
            if await p.wait(): raise RuntimeError("MEDIA_TOOL_FAILED")
            return bytes(data)
        task=asyncio.create_task(read())
        try:
            while not task.done():
                if time.monotonic()>deadline: raise TimeoutError()
                if sum(f.stat().st_size for f in Path(folder).glob("*") if f.is_file())>3*MAX_BYTES: raise Rejected("STORAGE_LIMIT")
                await asyncio.wait({task},timeout=.3)
            return await task
        finally:
            if not task.done(): task.cancel()
            await asyncio.gather(task,return_exceptions=True)
    finally:
        if p.returncode is None:
            try: os.killpg(p.pid,signal.SIGKILL)
            except ProcessLookupError: pass
            await p.wait()
def ytdlp(): return ["yt-dlp","--ignore-config","--no-playlist","--no-progress","--socket-timeout","15","--retries","1","--fragment-retries","1"]
async def resolve(job,folder,deadline):
    ids=allowed()
    if not ids: raise Rejected("NO_AUTHORIZED_SOURCES")
    s=job.source_url
    if s.startswith("ytsearch1:"):
        term=s[10:].strip()
        if not term or len(term)>200: raise Rejected("INVALID_SEARCH")
        # Search metadata only; reject before any media download.
        out=json.loads(await cmd(ytdlp()+["--flat-playlist","--skip-download","--dump-single-json","--",s],folder,deadline))
        entries=out.get("entries") or []
        if len(entries)!=1: raise Rejected("NO_RESULT")
        v=entries[0].get("id","")
    else: v=canonical(s)
    if v not in ids: raise Rejected("SOURCE_NOT_AUTHORIZED")
    info=json.loads(await cmd(ytdlp()+["--skip-download","--dump-single-json","--",source_url(v)],folder,deadline))
    if info.get("id")!=v or info.get("is_live") or not 0<(info.get("duration") or 0)<=job.max_duration_s: raise Rejected("INVALID_MEDIA")
    return v,info
def artwork(folder):
    for file in Path(folder).glob("source.*"):
        if file.suffix.lower() not in (".jpg",".jpeg",".webp",".png") or file.stat().st_size>10*1024**2: continue
        try:
            with Image.open(file) as im:
                im.thumbnail((800,800))
                out=Path(folder)/"cover.jpg"
                im.convert("RGB").save(out,quality=88)
                return out
        except Exception: continue
    return None
def upload(path,key,mime):
    import boto3
    from botocore.config import Config
    client=boto3.client("s3",endpoint_url="https://"+os.environ["R2_ACCOUNT_ID"]+".r2.cloudflarestorage.com",aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],region_name="auto",config=Config(connect_timeout=10,read_timeout=30,retries={"total_max_attempts":2},s3={"addressing_style":"path"}))
    try:
        client.upload_file(str(path),os.environ["R2_BUCKET"],key,ExtraArgs={"ContentType":mime,"CacheControl":"public, max-age=31536000, immutable"})
        if client.head_object(Bucket=os.environ["R2_BUCKET"],Key=key)["ContentLength"]!=path.stat().st_size: raise RuntimeError("UPLOAD_MISMATCH")
    finally: client.close()
async def process(job):
    deadline=time.monotonic()+TIMEOUT
    with tempfile.TemporaryDirectory(prefix="zest-") as folder:
        v,info=await resolve(job,folder,deadline)
        await cmd(ytdlp()+["-f","bestaudio/best","--max-filesize",str(MAX_BYTES),"--match-filter",f"duration <= {job.max_duration_s} & !is_live","-x","--audio-format","m4a","--audio-quality","0","--embed-thumbnail","--embed-metadata","--write-thumbnail","-o","source.%(ext)s","--",source_url(v)],folder,deadline)
        source=Path(folder)/"source.m4a"
        if not source.is_file() or not 0<source.stat().st_size<=MAX_BYTES: raise Rejected("INVALID_FILE")
        dest=Path(folder)/"final.m4a"
        # Normalize to AAC and put MP4 index first; artwork is separately uploaded.
        await cmd(["ffmpeg","-v","error","-nostdin","-i",str(source),"-map","0:a:0","-map_metadata","0","-c:a","aac","-b:a","256k","-threads","1","-movflags","+faststart",str(dest)],folder,deadline)
        probe=json.loads(await cmd(["ffprobe","-v","error","-show_format","-show_streams","-of","json",str(dest)],folder,deadline))
        duration=float(probe["format"]["duration"])
        if not 0<duration<=job.max_duration_s or not 0<dest.stat().st_size<=MAX_BYTES or probe["streams"][0]["codec_name"]!="aac": raise Rejected("INVALID_AUDIO")
        art=artwork(folder)
        url=source_url(v);tid="track_"+hashlib.sha256(url.encode()).hexdigest();title=clean(info.get("track") or info.get("title"),"Untitled")
        r2_key=f"audio/{tid}/{job.attempt_id}/{slug(title)}.m4a"
        art_key=f"artwork/{tid}/{job.attempt_id}/cover.jpg" if art else None
        # Blocking uploads are joined before temp-file removal. SDK timeout is not a hard whole-job deadline.
        await asyncio.to_thread(upload,dest,r2_key,"audio/mp4")
        if art:
            try: await asyncio.to_thread(upload,art,art_key,"image/jpeg")
            except Exception: art_key=None
        return dict(ok=True,source_url=url,track_id=tid,title=title,artist=clean(info.get("artist") or info.get("uploader"),"Unknown Artist"),album=clean(info.get("album"),"Unknown Album"),duration_s=duration,r2_key=r2_key,art_key=art_key,codec="aac",content_type="audio/mp4")
app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
active=set()
@app.get("/health")
async def health(): return {"ok":True,"status":"healthy","service":"zest-ingestor"}
@app.post("/ingest")
async def ingest(request:Request):
    secret=os.getenv("INGEST_SECRET","")
    if len(secret)<32 or not hmac.compare_digest(request.headers.get("Authorization","").encode(),("Bearer "+secret).encode()): return JSONResponse({"ok":False,"error":"UNAUTHORIZED"},401)
    try:
        raw=bytearray()
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw)>8192:return JSONResponse({"ok":False,"error":"BODY_LIMIT"},413)
        job=Job.model_validate_json(raw)
    except Exception:return JSONResponse({"ok":False,"error":"INVALID_REQUEST"},400)
    k=(job.job_id,job.attempt_id)
    if k in active or len(active)>=MAX_JOBS:return JSONResponse({"ok":False,"error":"BUSY"},503)
    active.add(k)
    try:return await process(job)
    except Rejected as e:return JSONResponse({"ok":False,"error":str(e)},422)
    except Exception:return JSONResponse({"ok":False,"error":"PROCESSING_FAILED"},503)
    finally:active.discard(k)
