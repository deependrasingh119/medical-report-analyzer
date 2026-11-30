import hashlib
import hmac
import ipaddress
import os
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field

router = APIRouter(prefix="/auth", tags=["local-demo-auth"])

SESSION_COOKIE = "carelens_demo_session"
SESSION_MAX_AGE_SECONDS = 12 * 60 * 60
PASSWORD_SCRYPT_N = 2**14
PASSWORD_SCRYPT_R = 8
PASSWORD_SCRYPT_P = 1
PASSWORD_HASH_BYTES = 32
PASSWORD_SALT_BYTES = 16
EMAIL_PATTERN = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,253}\.[^@\s]{2,63}$")
AUTH_DB_PATH = Path(__file__).resolve().parents[2] / ".local" / "carelens-auth.sqlite3"


class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=12, max_length=128)


class UserSummary(BaseModel):
    id: str
    email: str
    display_name: str


@contextmanager
def _database() -> Iterator[sqlite3.Connection]:
    path = Path(os.environ.get("CARELEN_AUTH_DB_PATH", AUTH_DB_PATH))
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=5)
    connection.row_factory = sqlite3.Row
    try:
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA busy_timeout = 5000")
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_salt BLOB NOT NULL,
                password_hash BLOB NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS sessions_expiry_idx
                ON sessions(expires_at);
            """
        )
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def _require_loopback(request: Request) -> None:
    client = request.client
    try:
        is_loopback = (
            client is not None
            and ipaddress.ip_address(client.host).is_loopback
        )
    except ValueError:
        is_loopback = False

    if not is_loopback:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Local demo accounts are available only on this computer.",
        )


def _normalize_email(email: str) -> str:
    normalized = email.strip().casefold()
    if not EMAIL_PATTERN.fullmatch(normalized):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Enter a valid email address.",
        )
    return normalized


def _password_hash(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=PASSWORD_SCRYPT_N,
        r=PASSWORD_SCRYPT_R,
        p=PASSWORD_SCRYPT_P,
        dklen=PASSWORD_HASH_BYTES,
    )


def _session_hash(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def _user_summary(row: sqlite3.Row) -> UserSummary:
    email = str(row["email"])
    account_name = email.partition("@")[0]
    display_name = " ".join(
        part.capitalize() for part in re.split(r"[._-]+", account_name) if part
    ) or "Demo User"
    return UserSummary(
        id=str(row["id"]),
        email=email,
        display_name=display_name,
    )


def _set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        max_age=SESSION_MAX_AGE_SECONDS,
        httponly=True,
        secure=False,
        samesite="strict",
        path="/api/v1/auth",
    )


@router.post("/register", response_model=UserSummary, status_code=201)
def register(
    credentials: Credentials,
    request: Request,
    response: Response,
) -> UserSummary:
    _require_loopback(request)
    email = _normalize_email(credentials.email)
    salt = secrets.token_bytes(PASSWORD_SALT_BYTES)
    password_hash = _password_hash(credentials.password, salt)
    user_id = secrets.token_urlsafe(18)
    token = secrets.token_urlsafe(32)
    now = int(time.time())

    try:
        with _database() as connection:
            connection.execute(
                """
                INSERT INTO users (id, email, password_salt, password_hash, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (user_id, email, salt, password_hash, now),
            )
            connection.execute(
                "DELETE FROM sessions WHERE expires_at <= ?",
                (now,),
            )
            connection.execute(
                "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (
                    _session_hash(token),
                    user_id,
                    now + SESSION_MAX_AGE_SECONDS,
                ),
            )
    except sqlite3.IntegrityError as error:
        if "users.email" in str(error):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists.",
            ) from error
        raise

    _set_session_cookie(response, token)
    return UserSummary(
        id=user_id,
        email=email,
        display_name=_user_summary(
            {"id": user_id, "email": email}
        ).display_name,
    )


@router.post("/login", response_model=UserSummary)
def login(
    credentials: Credentials,
    request: Request,
    response: Response,
) -> UserSummary:
    _require_loopback(request)
    email = _normalize_email(credentials.email)
    now = int(time.time())
    with _database() as connection:
        row = connection.execute(
            "SELECT id, email, password_salt, password_hash FROM users WHERE email = ?",
            (email,),
        ).fetchone()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Email or password is incorrect.",
            )

        candidate_hash = _password_hash(credentials.password, row["password_salt"])
        if not hmac.compare_digest(candidate_hash, row["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Email or password is incorrect.",
            )

        connection.execute(
            "DELETE FROM sessions WHERE expires_at <= ?",
            (now,),
        )
        token = secrets.token_urlsafe(32)
        connection.execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            (
                _session_hash(token),
                row["id"],
                now + SESSION_MAX_AGE_SECONDS,
            ),
        )
        user = _user_summary(row)

    _set_session_cookie(response, token)
    return user


@router.get("/me", response_model=UserSummary)
def current_user(request: Request) -> UserSummary:
    _require_loopback(request)
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign in to continue.",
        )

    now = int(time.time())
    with _database() as connection:
        row = connection.execute(
            """
            SELECT users.id, users.email
            FROM sessions
            JOIN users ON users.id = sessions.user_id
            WHERE sessions.token_hash = ? AND sessions.expires_at > ?
            """,
            (_session_hash(token), now),
        ).fetchone()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Sign in to continue.",
            )
        return _user_summary(row)


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response) -> None:
    _require_loopback(request)
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        with _database() as connection:
            connection.execute(
                "DELETE FROM sessions WHERE token_hash = ?",
                (_session_hash(token),),
            )
    response.delete_cookie(
        key=SESSION_COOKIE,
        httponly=True,
        secure=False,
        samesite="strict",
        path="/api/v1/auth",
    )
