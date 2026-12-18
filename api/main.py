import datetime as dt
import json
import threading
import re
from contextlib import asynccontextmanager
from typing import Annotated, Literal
from urllib.parse import quote
from uuid import UUID

import httpx
import psycopg
from fastapi import Body, FastAPI, Depends, File, Form, HTTPException, Request, Response, UploadFile
from vosk import KaldiRecognizer, Model, SetLogLevel
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from psycopg.types.json import Jsonb
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from accounts import ORIGIN, pool, router, user


@asynccontextmanager
async def lifespan(app):
    pool.open(wait=True)
    with pool.connection() as db, open("schema.sql") as schema:
        db.execute(schema.read())
    yield
    pool.close()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(router)
SetLogLevel(-1)
speech_model = Model("/opt/speech")
slots = threading.BoundedSemaphore(2)


@app.post("/api/voice")
def transcribe(audio: Annotated[bytes, Body(media_type="application/octet-stream")]):
    # The client sends little-endian mono 16-bit PCM at 16 kHz.
    if not 3200 <= len(audio) <= 22 * 32000 or len(audio) % 2:
        raise HTTPException(400, "Запишите фразу длительностью до 20 секунд")
    if not slots.acquire(blocking=False):
        raise HTTPException(429, "Распознавание занято. Попробуйте ещё раз")
    try:
        engine = KaldiRecognizer(speech_model, 16000)
        parts = []
        for i in range(0, len(audio), 8000):
            if engine.AcceptWaveform(audio[i:i+8000]):
                parts.append(json.loads(engine.Result())["text"])
        parts.append(json.loads(engine.FinalResult())["text"])
        text = " ".join(part for part in parts if part)
        if not text:
            raise HTTPException(422, "Не удалось расслышать. Попробуйте ещё раз")
        return {"text": text[0].upper() + text[1:]}
    finally:
        slots.release()


@app.middleware("http")
async def protect(request: Request, call_next):
    if request.method not in {"GET", "HEAD"} and (
        request.headers.get("origin", ORIGIN) != ORIGIN or request.headers.get("x-ritm") != "1"
    ):
        return JSONResponse({"detail": "Запрос с другого сайта запрещён"}, status_code=403)
    result = await call_next(request)
    result.headers["Cache-Control"] = "private, no-store"
    return result


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return JSONResponse({"detail": "Проверьте заполнение полей"}, status_code=422)


@app.exception_handler(httpx.HTTPError)
async def provider_error(request, exc):
    return JSONResponse({"detail": "Сервис входа временно недоступен"}, status_code=502)


@app.exception_handler(psycopg.errors.ForeignKeyViolation)
async def conflict(request, exc):
    return JSONResponse({"detail": "Список недоступен. Обновите страницу"}, status_code=409)


@app.get("/api/health")
def health():
    with pool.connection() as db:
        db.execute("SELECT 1")
    return {"ok": True}


READ = """
    SELECT t.id, t.title, t.notes, t.due, t.at_time, t.list_id, t.done, t.starred, t.rev, t.recurrence,
        COALESCE((SELECT json_agg(json_build_object('id', f.id, 'name', f.name,
                          'size', octet_length(f.content)) ORDER BY f.created_at)
                  FROM files f WHERE f.task_id=t.id),'[]') AS files
    FROM tasks t WHERE t.owner=%s
"""


@app.get("/api/state")
def state(me=Depends(user)):
    uid = (me["id"],)
    with pool.connection() as db:
        lists = db.execute("SELECT id,name,color FROM lists WHERE owner=%s ORDER BY created_at,name", uid)
        tasks = db.execute(READ + " ORDER BY t.created_at DESC", uid)
        return {"user": me, "lists": lists.fetchall(), "tasks": tasks.fetchall()}


class ListInfo(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    color: Literal["blue", "green", "purple", "orange", "pink", "teal"]


@app.post("/api/lists")
@app.put("/api/lists/{lid}")
def save_list(body: ListInfo, lid: UUID | None = None, me=Depends(user)):
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "Укажите название списка")
    with pool.connection() as db:
        data = (name, body.color, me["id"])
        if lid is None:
            return db.execute("INSERT INTO lists(name,color,owner) VALUES(%s,%s,%s) RETURNING id", data).fetchone()
        row = db.execute("UPDATE lists SET name=%s,color=%s WHERE owner=%s AND id=%s RETURNING id",
                         (*data, lid)).fetchone()
        if not row:
            raise HTTPException(404, "Список не найден")
        return row


@app.delete("/api/lists/{lid}")
def delete_list(lid: UUID, me=Depends(user)):
    with pool.connection() as db:
        db.execute("DELETE FROM lists WHERE owner=%s AND id=%s", (me["id"], lid))
    return {"ok": True}


class Recurrence(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["daily", "interval", "workdays", "weekly", "monthly", "month_workday", "quarter_workday"]
    interval: int = Field(default=1, ge=1, le=365, strict=True)
    days: list[Annotated[int, Field(strict=True)]] = Field(default_factory=list, max_length=67)
    until: dt.date | None = None
    states: dict[dt.date, Literal["done", "skip"]] = Field(default_factory=dict)

    @model_validator(mode="after")
    def valid_days(self):
        # ISO weekdays, calendar dates or ordinal working days. -1 means last.
        limits = {"weekly": 7, "monthly": 31, "month_workday": 23, "quarter_workday": 66}
        limit = limits.get(self.kind)
        if limit:
            allowed = set(range(1, limit + 1))
            if self.kind != "weekly":
                allowed.add(-1)
            if not self.days or not set(self.days) <= allowed or len(set(self.days)) != len(self.days):
                raise ValueError("Invalid selection")
        elif self.days:
            raise ValueError("Unexpected days")
        if self.kind != "interval" and self.interval != 1:
            raise ValueError("Unexpected interval")
        return self


class Task(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    notes: str = Field(default="", max_length=10000)
    due: dt.date | None = None
    at_time: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    list_id: UUID | None = None
    starred: bool = False
    done: bool = False
    recurrence: Recurrence | None = None
    rev: int = 0
    keep: list[UUID] = Field(default_factory=list, max_length=10)


MAX_BYTES = 25 * 1024 * 1024


@app.post("/api/tasks")
@app.put("/api/tasks/{tid}")
def save_task(data: Annotated[str, Form()], uploads: Annotated[list[UploadFile] | None, File()] = None,
              tid: UUID | None = None, me=Depends(user)):
    try:
        task = Task.model_validate_json(data)
    except ValidationError:
        raise HTTPException(422, "Проверьте поля задачи")
    if not task.title.strip() or (task.at_time and not task.due):
        raise HTTPException(400, "Укажите название задачи и дату для времени")
    rule = task.recurrence
    if rule and (not task.due or task.done or (rule.until and rule.until < task.due)):
        raise HTTPException(422, "Проверьте даты и параметры повтора")
    uploads = uploads or []
    if len(uploads) + len(task.keep) > 10:
        raise HTTPException(413, "Можно прикрепить до 10 файлов")
    uid = me["id"]
    recurrence = Jsonb(rule.model_dump(mode="json")) if rule else None
    values = (task.title.strip(), task.notes, task.due, task.at_time, task.list_id,
              task.starred, task.done, recurrence, uid)
    with pool.connection() as db:
        if tid is None:
            tid = db.execute("""
                INSERT INTO tasks(title,notes,due,at_time,list_id,starred,done,recurrence,owner)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id
            """, values).fetchone()["id"]
        else:
            row = db.execute("""
                UPDATE tasks SET title=%s,notes=%s,due=%s,at_time=%s,list_id=%s,starred=%s,done=%s,
                                 recurrence=%s,rev=rev+1
                WHERE owner=%s AND id=%s AND rev=%s AND (recurrence IS NULL OR %s) RETURNING id
            """, (*values, tid, task.rev, "recurrence" in task.model_fields_set)).fetchone()
            if not row:
                raise HTTPException(409, "Задача изменилась. Откройте её заново")
            db.execute("DELETE FROM files WHERE task_id=%s AND NOT (id=ANY(%s::uuid[]))", (tid, task.keep))
        size = db.execute("SELECT coalesce(sum(octet_length(content)),0) AS n FROM files WHERE task_id=%s",
                          (tid,)).fetchone()["n"]
        for upload in uploads:
            name = re.sub(r'[\x00-\x1f\x7f/\\]', "_", upload.filename or "файл")[:220]
            content = upload.file.read(MAX_BYTES + 1 - size)
            size += len(content)
            if size > MAX_BYTES:
                raise HTTPException(413, "Максимум 25 МБ на задачу")
            db.execute("INSERT INTO files(task_id,name,content) VALUES(%s,%s,%s)", (tid, name, content))
        return db.execute(READ + " AND t.id=%s", (uid, tid)).fetchone()


@app.delete("/api/tasks/{tid}")
def delete_task(tid: UUID, me=Depends(user)):
    with pool.connection() as db:
        db.execute("DELETE FROM tasks WHERE id=%s AND owner=%s", (tid, me["id"]))
    return {"ok": True}


@app.get("/api/files/{fid}")
def download(fid: UUID, preview: bool = False, me=Depends(user)):
    with pool.connection() as db:
        row = db.execute("""
            SELECT name,content FROM files f JOIN tasks t ON t.id=f.task_id
            WHERE f.id=%s AND t.owner=%s
        """, (fid, me["id"])).fetchone()
    if not row:
        raise HTTPException(404, "Файл не найден")
    content = row["content"]
    if preview:
        for signature, kind in [(b"\x89PNG\r\n\x1a\n", "png"), (b"\xff\xd8\xff", "jpeg"), (b"GIF8", "gif")]:
            if content.startswith(signature):
                return Response(content, media_type="image/" + kind)
    return Response(content, media_type="application/octet-stream",
                    headers={"Content-Disposition": "attachment; filename*=UTF-8''" + quote(row["name"], safe="")})
