"""A save is in the database before the app hears about it."""

import asyncio
import importlib
import pkgutil
from typing import Any

import pytest
from fastapi import FastAPI

from muttmetrics.api import deps, routes
from muttmetrics.api.deps import DbSession, get_db


class _FakeSession:
    """Stands in for the database: writes down when it was asked to commit."""

    def __init__(self, events: list[Any], *, fails: bool) -> None:
        self.events = events
        self.fails = fails

    def commit(self) -> None:
        if self.fails:
            raise RuntimeError("the database said no")
        self.events.append("commit")

    def rollback(self) -> None:
        self.events.append("rollback")

    def close(self) -> None:
        pass


def _post(monkeypatch: pytest.MonkeyPatch, *, fails: bool) -> list[Any]:
    """POST to a one-route app that uses the real DbSession; what happened, in order."""
    events: list[Any] = []
    monkeypatch.setattr(
        deps, "get_session_factory", lambda: lambda: _FakeSession(events, fails=fails)
    )
    app = FastAPI()

    @app.post("/thing", status_code=201)
    def make_thing(session: DbSession) -> dict[str, bool]:
        return {"saved": True}

    async def receive() -> dict[str, Any]:
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message: Any) -> None:
        if message["type"] == "http.response.start":
            events.append(message["status"])

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/thing",
        "raw_path": b"/thing",
        "root_path": "",
        "query_string": b"",
        "headers": [],
        "client": ("test", 1),
        "server": ("test", 80),
    }

    async def call() -> None:
        try:
            await app(scope, receive, send)
        except RuntimeError:
            pass  # the server logs it; the answer is already in events

    asyncio.run(call())
    return events


def test_the_commit_comes_before_the_reply(monkeypatch: pytest.MonkeyPatch) -> None:
    assert _post(monkeypatch, fails=False) == ["commit", 201]


def test_a_failed_commit_is_never_reported_as_saved(monkeypatch: pytest.MonkeyPatch) -> None:
    assert _post(monkeypatch, fails=True) == ["rollback", 500]


def test_every_route_uses_the_session_that_commits_first() -> None:
    found: dict[str, Any] = {}
    for info in pkgutil.iter_modules(routes.__path__):
        module = importlib.import_module(f"{routes.__name__}.{info.name}")
        for route in module.router.routes:
            for dep in route.dependant.dependencies:
                if dep.call is get_db:
                    found[f"{info.name}: {sorted(route.methods)} {route.path}"] = dep.scope
    assert len(found) > 20
    assert [route for route, scope in found.items() if scope != "function"] == []
