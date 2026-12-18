"""Keycloak is reachable only on the Compose network. The browser sees our own UI."""
import base64
import hashlib
import os
import secrets
from typing import Literal
from urllib.parse import urlencode
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from pydantic import BaseModel, EmailStr, Field

pool = ConnectionPool(open=False, kwargs={"row_factory": dict_row}, min_size=1, max_size=12)
router = APIRouter(prefix="/api")
ORIGIN = os.environ["PUBLIC_URL"].rstrip("/")
SECURE = ORIGIN.startswith("https://")
KC = "http://keycloak:8080/kc"
OIDC = "/realms/ritm/protocol/openid-connect"
USERS = KC + "/admin/realms/ritm/users"
CALLBACK = ORIGIN + "/api/auth/callback"
WEB = dict(client_id="ritm-web", client_secret=os.environ["OIDC_SECRET"])
LIFE = 90 * 86400
http = httpx.Client(timeout=12, trust_env=False)


def digest(token):
    return hashlib.sha256(token.encode()).digest()


def b64(data):
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def accounts(method, path="", **kwargs):
    token = http.post(KC + OIDC + "/token", data={
        "client_id": "ritm-accounts", "client_secret": os.environ["SERVICE_SECRET"],
        "grant_type": "client_credentials"
    }).raise_for_status().json()["access_token"]
    result = http.request(method, USERS + path, headers={"Authorization": "Bearer " + token}, **kwargs)
    if result.status_code == 409:
        raise HTTPException(409, "Эта почта уже зарегистрирована")
    if result.status_code == 400:
        raise HTTPException(400, "Проверьте имя, адрес почты и пароль")
    if result.status_code == 404:
        raise HTTPException(403, "Аккаунт недоступен")
    return result.raise_for_status()


def ensure_enabled(uid):
    if not accounts("GET", f"/{uid}").json()["enabled"]:
        raise HTTPException(403, "Аккаунт отключён")


def user(request: Request):
    key = digest(request.cookies.get("ritm", ""))
    with pool.connection() as db:
        person = db.execute("""
            SELECT p.id, p.name, p.email, p.admin, s.checked < now() - interval '5 minutes' recheck
            FROM sessions s JOIN people p ON p.id=s.owner
            WHERE s.digest=%s AND s.expires>now()
        """, (key,)).fetchone()
        if not person:
            raise HTTPException(401, "Войдите в аккаунт")
        if person.pop("recheck"):
            ensure_enabled(person["id"])
            db.execute("UPDATE sessions SET checked=now() WHERE digest=%s", (key,))
        return person


def admin(me=Depends(user)):
    if not me["admin"]:
        raise HTTPException(403, "Нужны права администратора")
    return me


def remember(db, response, uid):
    raw = secrets.token_urlsafe(36)
    db.execute("DELETE FROM sessions WHERE expires<=now()")
    db.execute("INSERT INTO sessions(digest,owner,expires) VALUES(%s,%s,now()+interval '90 days')",
               (digest(raw), uid))
    response.set_cookie("ritm", raw, max_age=LIFE, httponly=True, secure=SECURE, samesite="lax")


def create_profile(db, uid, email, name):
    created = db.execute("""
        INSERT INTO people(id,email,name) VALUES(%s,%s,%s)
        ON CONFLICT (id) DO NOTHING RETURNING id
    """, (uid, email.lower(), name)).fetchone()
    if created:
        for title, color in [("Работа", "blue"), ("Личное", "purple"), ("Покупки", "orange"), ("Здоровье", "green")]:
            db.execute("INSERT INTO lists(owner,name,color) VALUES(%s,%s,%s)", (uid, title, color))


@router.get("/auth/start")
def start():
    # The random verifier stays in a short-lived HttpOnly cookie. Its hash binds
    # the callback to this browser, even if multiple sign-ins are attempted.
    verifier = secrets.token_urlsafe(48)
    state = b64(digest("state:" + verifier))
    query = urlencode(dict(client_id=WEB["client_id"], response_type="code", scope="openid email profile",
                           prompt="login", redirect_uri=CALLBACK, state=state,
                           code_challenge_method="S256", code_challenge=b64(digest(verifier))))
    response = RedirectResponse(ORIGIN + "/kc" + OIDC + "/auth?" + query, 303)
    response.set_cookie("oidc", verifier, max_age=600, httponly=True, samesite="lax",
                        secure=SECURE, path="/api/auth/callback")
    return response


@router.get("/auth/callback")
def callback(request: Request, state: str = "", code: str = ""):
    verifier = request.cookies.get("oidc")
    if not verifier or not code or not secrets.compare_digest(state.encode(), b64(digest("state:" + verifier)).encode()):
        return RedirectResponse("/?auth=expired", 303)
    token = http.post(KC + OIDC + "/token", data=dict(
        **WEB, grant_type="authorization_code", code=code, redirect_uri=CALLBACK, code_verifier=verifier))
    if not token.is_success:
        return RedirectResponse("/?auth=expired", 303)
    tokens = token.json()
    claims = http.get(KC + OIDC + "/userinfo",
                      headers={"Authorization": "Bearer " + tokens["access_token"]}).raise_for_status().json()
    # No provider tokens are persisted by the app or sent to JavaScript.
    http.post(KC + OIDC + "/logout", data=dict(**WEB, refresh_token=tokens["refresh_token"]))
    uid = UUID(claims["sub"])
    response = RedirectResponse("/", 303)
    response.delete_cookie("oidc", path="/api/auth/callback")
    with pool.connection() as db:
        create_profile(db, uid, claims["email"], claims.get("given_name") or claims["email"].split("@")[0])
        remember(db, response, uid)
    return response


class Mail(BaseModel):
    email: EmailStr


class Signup(Mail):
    name: str = Field(min_length=1, max_length=60)
    password: str = Field(min_length=10, max_length=128)


def credential(password):
    return {"type": "password", "temporary": False, "value": password}


@router.post("/auth/register")
def register(body: Signup, response: Response):
    email, name = body.email.lower(), body.name.strip()
    if not name:
        raise HTTPException(400, "Укажите имя")
    result = accounts("POST", json={
        "email": email, "username": email, "firstName": name, "lastName": "Пользователь",
        "enabled": True, "credentials": [credential(body.password)]
    })
    uid = UUID(result.headers["location"].rstrip("/").split("/")[-1])
    with pool.connection() as db:
        create_profile(db, uid, email, name)
        remember(db, response, uid)
    return {"ok": True}


@router.post("/auth/logout")
def logout(request: Request, response: Response):
    with pool.connection() as db:
        db.execute("DELETE FROM sessions WHERE digest=%s", (digest(request.cookies.get("ritm", "")),))
    response.delete_cookie("ritm")
    return {"ok": True}


@router.post("/auth/request")
def request_help(body: Mail):
    with pool.connection() as db:
        db.execute("UPDATE people SET requested_at=now() WHERE email=%s AND requested_at IS NULL",
                   (body.email.lower(),))
    return {"ok": True}


@router.get("/admin/users")
def users(me=Depends(admin)):
    with pool.connection() as db:
        return db.execute("""
            SELECT id,email,name,admin,requested_at FROM people
            ORDER BY requested_at ASC NULLS LAST, created_at DESC
        """).fetchall()


@router.post("/admin/{uid}/dismiss")
def dismiss(uid: UUID, me=Depends(admin)):
    with pool.connection() as db:
        db.execute("UPDATE people SET requested_at=NULL WHERE id=%s", (uid,))
    return {"ok": True}


@router.post("/admin/{uid}/link/{kind}")
def issue(uid: UUID, kind: Literal["login", "reset"], me=Depends(admin)):
    raw = secrets.token_urlsafe(32)
    with pool.connection() as db:
        person = db.execute("SELECT admin FROM people WHERE id=%s FOR UPDATE", (uid,)).fetchone()
        if not person or (person["admin"] and uid != me["id"]):
            raise HTTPException(403, "Для этого аккаунта ссылка недоступна")
        db.execute("DELETE FROM links WHERE owner=%s", (uid,))
        db.execute("""
            INSERT INTO links(digest, owner, kind, expires, issuer)
            VALUES (%s,%s,%s,now()+interval '15 minutes',%s)
        """, (digest(raw), uid, kind, me["id"]))
        db.execute("UPDATE people SET requested_at=NULL WHERE id=%s", (uid,))
    return {"url": f"{ORIGIN}/#{kind}={raw}"}


class UseLink(BaseModel):
    token: str = Field(min_length=32, max_length=100)
    password: str | None = Field(default=None, min_length=10, max_length=128)


@router.post("/auth/use/{kind}")
def use_link(kind: Literal["login", "reset"], body: UseLink, response: Response):
    with pool.connection() as db:
        link = db.execute("""
            SELECT p.id FROM people p JOIN links l ON p.id=l.owner
            WHERE l.digest=%s AND l.kind=%s AND l.expires>now() FOR UPDATE OF p, l
        """, (digest(body.token), kind)).fetchone()
        if not link:
            raise HTTPException(400, "Ссылка уже использована или срок её действия истёк")
        uid = link["id"]
        ensure_enabled(uid)
        if kind == "reset":
            if not body.password:
                raise HTTPException(400, "Введите новый пароль")
            accounts("PUT", f"/{uid}/reset-password", json=credential(body.password))
            db.execute("DELETE FROM sessions WHERE owner=%s", (uid,))
        else:
            remember(db, response, uid)
        db.execute("DELETE FROM links WHERE owner=%s", (uid,))
    return {"ok": True}
