from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from server import create_app


def test_index_serves_custom_spa() -> None:
    client = TestClient(create_app())
    res = client.get("/")
    assert res.status_code == 200
    assert "Obsidian Glass Local AI Studio" in res.text


def test_config_endpoint_returns_defaults() -> None:
    client = TestClient(create_app())
    res = client.get("/api/config")
    assert res.status_code == 200
    data = res.json()
    assert "default_ollama_host" in data
    assert "default_lmstudio_host" in data
    assert "default_system_prompt" in data


def test_health_with_mocked_ollama_and_lmstudio() -> None:
    client = TestClient(create_app())
    mocked_ollama = SimpleNamespace(models=[SimpleNamespace(model="gemma3")])

    with patch("ollama.Client.list", return_value=mocked_ollama):
        with patch("server.fetch_lmstudio_models", return_value=["meta-llama-3-8b-instruct"]):
            res = client.get("/api/health?ollama_enabled=true&lmstudio_enabled=true")

    assert res.status_code == 200
    data = res.json()
    assert data["connected"] is True
    assert data["ollama_connected"] is True
    assert data["lmstudio_connected"] is True
    assert "[Ollama] gemma3" in data["models"]
    assert "[LM Studio] meta-llama-3-8b-instruct" in data["models"]


def test_health_handles_offline_ollama() -> None:
    client = TestClient(create_app())
    with patch("ollama.Client.list", side_effect=httpx.ConnectError("offline")):
        res = client.get("/api/health?ollama_enabled=true&lmstudio_enabled=false")

    assert res.status_code == 200
    data = res.json()
    assert data["connected"] is False
    assert data["ollama_connected"] is False
    assert data["models"] == []


def test_chat_stream_ollama_and_saves_history(tmp_path: Path, monkeypatch) -> None:
    import server

    monkeypatch.setattr(server, "WORKSPACE_DIR", tmp_path)
    client = TestClient(create_app())

    chunks = iter([
        {"message": {"content": "Local "}},
        {"message": {"content": "AI works!"}},
    ])

    with patch("ollama.Client.chat", return_value=chunks):
        res = client.post(
            "/api/chat/stream",
            json={
                "model": "[Ollama] gemma3",
                "messages": [{"role": "user", "content": "Hello"}],
                "system_prompt": "Be concise",
                "username": "Tester",
            },
        )

    assert res.status_code == 200
    assert "Local " in res.text
    assert "AI works!" in res.text
    assert '"done": true' in res.text

    chats_res = client.get("/api/chats")
    assert chats_res.status_code == 200
    chats = chats_res.json()["chats"]
    assert len(chats) == 1
    chat_id = chats[0]["chat_id"]

    del_res = client.delete(f"/api/chats/{chat_id}")
    assert del_res.status_code == 200


def test_translate_stream_lmstudio() -> None:
    client = TestClient(create_app())

    class FakeStreamResponse:
        def raise_for_status(self) -> None:
            pass

        def iter_lines(self):
            yield 'data: {"choices": [{"delta": {"content": "Hello "}}]}'
            yield 'data: {"choices": [{"delta": {"content": "world!"}}]}'
            yield "data: [DONE]"

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc_val, exc_tb):
            pass

    with patch("httpx.Client.stream", return_value=FakeStreamResponse()):
        res = client.post(
            "/api/translate/stream",
            json={
                "model": "[LM Studio] meta-llama-3-8b-instruct",
                "text": "Bonjour le monde",
                "src_lang": "French",
                "target_lang": "English",
                "tone": "Neutral",
            },
        )

    assert res.status_code == 200
    assert "Hello " in res.text
    assert "world!" in res.text


def test_transcript_export() -> None:
    client = TestClient(create_app())
    res = client.post(
        "/api/transcript",
        json={
            "messages": [
                {"role": "assistant", "content": "How may I assist you?"},
                {"role": "user", "content": "Hi!"},
            ],
            "username": "Abhijeet",
            "model_name": "[Ollama] gemma3",
        },
    )
    assert res.status_code == 200
    assert "# Kllama Transcript" in res.text
    assert "Abhijeet" in res.text
