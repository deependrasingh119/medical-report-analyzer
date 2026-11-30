import asyncio
import sqlite3
from pathlib import Path

import httpx
import pytest

from backend.app import auth
from backend.app.main import app

TEST_EMAIL = "demo.user@example.test"
TEST_PASSWORD = "not-a-real-password-123"


async def _auth_flow(
    method: str,
    path: str,
    *,
    payload: dict[str, str] | None = None,
    client_host: str = "127.0.0.1",
) -> httpx.Response:
    transport = httpx.ASGITransport(
        app=app,
        client=(client_host, 12345),
    )
    async with httpx.AsyncClient(
        transport=transport,
        base_url="http://testserver",
    ) as client:
        return await client.request(method, path, json=payload)


def _request(
    method: str,
    path: str,
    *,
    payload: dict[str, str] | None = None,
    client_host: str = "127.0.0.1",
) -> httpx.Response:
    return asyncio.run(
        _auth_flow(
            method,
            path,
            payload=payload,
            client_host=client_host,
        )
    )


@pytest.fixture
def auth_database(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    path = tmp_path / "carelens-auth.sqlite3"
    monkeypatch.setattr(auth, "AUTH_DB_PATH", path)
    monkeypatch.delenv("CARELEN_AUTH_DB_PATH", raising=False)
    return path


def test_registration_stores_password_hash_and_sets_http_only_cookie(
    auth_database: Path,
) -> None:
    response = _request(
        "POST",
        "/api/v1/auth/register",
        payload={"email": TEST_EMAIL, "password": TEST_PASSWORD},
    )

    assert response.status_code == 201
    assert response.json()["email"] == TEST_EMAIL
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie
    assert "samesite=strict" in cookie
    assert "secure" not in cookie

    with sqlite3.connect(auth_database) as connection:
        stored_password = connection.execute(
            "SELECT password_hash FROM users WHERE email = ?",
            (TEST_EMAIL,),
        ).fetchone()[0]
        stored_session = connection.execute(
            "SELECT token_hash FROM sessions",
        ).fetchone()[0]

    assert stored_password != TEST_PASSWORD.encode()
    assert len(stored_password) == auth.PASSWORD_HASH_BYTES
    assert len(stored_session) == 64
    assert response.cookies.get(auth.SESSION_COOKIE)


def test_login_rejects_bad_password_and_accepts_correct_password(
    auth_database: Path,
) -> None:
    registered = _request(
        "POST",
        "/api/v1/auth/register",
        payload={"email": TEST_EMAIL, "password": TEST_PASSWORD},
    )
    assert registered.status_code == 201

    rejected = _request(
        "POST",
        "/api/v1/auth/login",
        payload={"email": TEST_EMAIL, "password": "wrong-password-123"},
    )
    assert rejected.status_code == 401
    assert rejected.json()["detail"] == "Email or password is incorrect."

    accepted = _request(
        "POST",
        "/api/v1/auth/login",
        payload={"email": TEST_EMAIL, "password": TEST_PASSWORD},
    )
    assert accepted.status_code == 200
    assert accepted.json()["email"] == TEST_EMAIL
    assert accepted.cookies.get(auth.SESSION_COOKIE)


def test_account_and_session_are_available_only_from_loopback(
    auth_database: Path,
) -> None:
    response = _request(
        "POST",
        "/api/v1/auth/register",
        payload={"email": TEST_EMAIL, "password": TEST_PASSWORD},
        client_host="192.0.2.10",
    )

    assert response.status_code == 403
    assert not auth_database.exists()


def test_duplicate_registration_is_reported_without_replacing_account(
    auth_database: Path,
) -> None:
    payload = {"email": TEST_EMAIL, "password": TEST_PASSWORD}
    first = _request("POST", "/api/v1/auth/register", payload=payload)
    duplicate = _request("POST", "/api/v1/auth/register", payload=payload)

    assert first.status_code == 201
    assert duplicate.status_code == 409


def test_logout_clears_session_and_cookie(
    auth_database: Path,
) -> None:
    async def scenario() -> tuple[httpx.Response, httpx.Response, httpx.Response]:
        transport = httpx.ASGITransport(
            app=app,
            client=("127.0.0.1", 12345),
        )
        async with httpx.AsyncClient(
            transport=transport,
            base_url="http://testserver",
        ) as client:
            await client.post(
                "/api/v1/auth/register",
                json={"email": TEST_EMAIL, "password": TEST_PASSWORD},
            )
            authenticated_response = await client.get("/api/v1/auth/me")
            logout_response = await client.post("/api/v1/auth/logout")
            current_user_response = await client.get("/api/v1/auth/me")
            return authenticated_response, logout_response, current_user_response

    authenticated_response, logout_response, current_user_response = asyncio.run(
        scenario()
    )

    assert authenticated_response.status_code == 200
    assert authenticated_response.json()["email"] == TEST_EMAIL
    assert logout_response.status_code == 204
    assert auth.SESSION_COOKIE in logout_response.headers["set-cookie"]
    assert current_user_response.status_code == 401


def test_missing_session_is_unauthorized(
    auth_database: Path,
) -> None:
    response = _request("GET", "/api/v1/auth/me")

    assert response.status_code == 401
