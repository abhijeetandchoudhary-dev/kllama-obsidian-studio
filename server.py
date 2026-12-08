from __future__ import annotations

import datetime
import json
import os
import uuid
from pathlib import Path
from typing import Any, Iterator

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, PlainTextResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from ollama import Client, ResponseError
from pydantic import BaseModel, Field

from kllama_core import (
    build_chat_payload,
    build_translation_payload,
    delete_chat_history,
    ensure_history_ignored,
    extract_message_text,
    list_chat_histories,
    list_model_names,
    load_chat_history,
    model_options,
    save_chat_history,
    transcript_as_markdown,
)

WORKSPACE_DIR = Path(__file__).resolve().parent
STATIC_DIR = WORKSPACE_DIR / "static"

DEFAULT_OLLAMA_HOST = os.getenv("OLLAMA_HOST", "http://localhost:11434")
DEFAULT_LMSTUDIO_HOST = os.getenv("LMSTUDIO_HOST", "http://localhost:1234")
DEFAULT_SYSTEM_PROMPT = (
    "You are Kllama, a helpful local AI assistant for students, builders, and "
    "researchers. Respond clearly, stay grounded in the user's request, and say "
    "when you are uncertain."
)
REQUEST_TIMEOUT_SECONDS = float(os.getenv("OLLAMA_TIMEOUT", "120"))
OLLAMA_ERRORS = (ResponseError, httpx.HTTPError, ConnectionError)


def normalize_host(host: str, default_host: str) -> str:
    cleaned = host.strip() or default_host
    if not cleaned.startswith("http://") and not cleaned.startswith("https://"):
        cleaned = f"http://{cleaned}"
    return cleaned.rstrip("/")


def make_ollama_client(ollama_host: str) -> Client:
    return Client(
        host=normalize_host(ollama_host, DEFAULT_OLLAMA_HOST),
        timeout=REQUEST_TIMEOUT_SECONDS,
        trust_env=False,
    )


def fetch_ollama_models(ollama_host: str) -> list[str]:
    response = make_ollama_client(ollama_host).list()
    return list_model_names(response)


def fetch_lmstudio_models(lmstudio_host: str) -> list[str]:
    base_url = normalize_host(lmstudio_host, DEFAULT_LMSTUDIO_HOST)
    models_url = f"{base_url}/models" if (base_url.endswith("/v1") or "/v1/" in base_url) else f"{base_url}/v1/models"
    with httpx.Client(timeout=5.0, trust_env=False) as http_client:
        response = http_client.get(models_url)
    response.raise_for_status()
    data = response.json()
    names = [str(item["id"]) for item in data.get("data", []) if item.get("id")]
    return sorted(names)


def stream_ollama_chat(
    ollama_host: str,
    model_name: str,
    payload: list[dict[str, str]],
    options: dict[str, float | int],
) -> Iterator[str]:
    client = make_ollama_client(ollama_host)
    stream = client.chat(
        model=model_name,
        messages=payload,
        options=options,
        stream=True,
    )
    wrote_any = False
    try:
        for chunk in stream:
            text = extract_message_text(chunk)
            if text:
                wrote_any = True
                yield text
    except OLLAMA_ERRORS as error:
        if not wrote_any:
            raise
        yield f"\n\n_Response interrupted: {error}_"


def stream_lmstudio_chat(
    lmstudio_host: str,
    model_name: str,
    payload: list[dict[str, str]],
    options: dict[str, float | int],
) -> Iterator[str]:
    base_url = normalize_host(lmstudio_host, DEFAULT_LMSTUDIO_HOST)
    chat_url = (
        f"{base_url}/chat/completions"
        if (base_url.endswith("/v1") or "/v1/" in base_url)
        else f"{base_url}/v1/chat/completions"
    )
    body: dict[str, Any] = {
        "model": model_name,
        "messages": payload,
        "temperature": options.get("temperature", 0.7),
        "top_p": options.get("top_p", 0.9),
        "stream": True,
    }
    if options.get("num_predict") is not None:
        body["max_tokens"] = options["num_predict"]

    wrote_any = False
    try:
        with httpx.Client(timeout=REQUEST_TIMEOUT_SECONDS, trust_env=False) as http_client:
            with http_client.stream("POST", chat_url, json=body) as response:
                response.raise_for_status()
                for line in response.iter_lines():
                    if not line.startswith("data: "):
                        continue
                    content = line[6:].strip()
                    if content == "[DONE]":
                        break
                    try:
                        chunk = json.loads(content)
                        text = chunk.get("choices", [{}])[0].get("delta", {}).get("content", "")
                        if text:
                            wrote_any = True
                            yield text
                    except Exception:
                        continue
    except Exception as error:
        if not wrote_any:
            raise
        yield f"\n\n_Response interrupted: {error}_"


class ChatStreamRequest(BaseModel):
    model: str
    messages: list[dict[str, str]]
    system_prompt: str = DEFAULT_SYSTEM_PROMPT
    temperature: float = 0.7
    top_p: float = 0.9
    max_tokens: int = 512
    username: str = "Student"
    chat_id: str | None = None
    ollama_host: str = DEFAULT_OLLAMA_HOST
    lmstudio_host: str = DEFAULT_LMSTUDIO_HOST


class TranslateStreamRequest(BaseModel):
    model: str
    text: str = Field(..., min_length=1, max_length=5000)
    src_lang: str = "Detect Language"
    target_lang: str = "English"
    tone: str = "Neutral"
    ollama_host: str = DEFAULT_OLLAMA_HOST
    lmstudio_host: str = DEFAULT_LMSTUDIO_HOST


class TranscriptRequest(BaseModel):
    messages: list[dict[str, str]]
    username: str = "Student"
    model_name: str = "Not selected"


def create_app() -> FastAPI:
    app = FastAPI(title="Kllama", version="0.3.0")
    ensure_history_ignored(WORKSPACE_DIR)

    if STATIC_DIR.exists():
        app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    @app.get("/")
    def index() -> FileResponse:
        index_file = STATIC_DIR / "index.html"
        if not index_file.exists():
            raise HTTPException(status_code=404, detail="Frontend assets not found")
        return FileResponse(str(index_file))

    @app.get("/api/config")
    def get_config() -> dict[str, Any]:
        return {
            "default_ollama_host": DEFAULT_OLLAMA_HOST,
            "default_lmstudio_host": DEFAULT_LMSTUDIO_HOST,
            "default_system_prompt": DEFAULT_SYSTEM_PROMPT,
        }

    @app.get("/api/health")
    def health(
        ollama_enabled: bool = True,
        lmstudio_enabled: bool = False,
        ollama_host: str = DEFAULT_OLLAMA_HOST,
        lmstudio_host: str = DEFAULT_LMSTUDIO_HOST,
    ) -> dict[str, Any]:
        ollama_models: list[str] = []
        lmstudio_models: list[str] = []
        ollama_connected = False
        lmstudio_connected = False

        if ollama_enabled:
            try:
                ollama_models = fetch_ollama_models(ollama_host)
                ollama_connected = True
            except Exception:
                ollama_connected = False

        if lmstudio_enabled:
            try:
                lmstudio_models = fetch_lmstudio_models(lmstudio_host)
                lmstudio_connected = True
            except Exception:
                lmstudio_connected = False

        models = [f"[Ollama] {m}" for m in ollama_models] + [f"[LM Studio] {m}" for m in lmstudio_models]
        return {
            "ollama_connected": ollama_connected,
            "lmstudio_connected": lmstudio_connected,
            "connected": (ollama_enabled and ollama_connected) or (lmstudio_enabled and lmstudio_connected),
            "models": models,
        }

    @app.get("/api/chats")
    def get_chats() -> dict[str, Any]:
        return {"chats": list_chat_histories(WORKSPACE_DIR)}

    @app.get("/api/chats/{chat_id}")
    def get_chat(chat_id: str) -> dict[str, Any]:
        safe_id = Path(chat_id).name
        file_path = WORKSPACE_DIR / "chat-history" / f"chat_history_{safe_id}.json"
        if not file_path.exists():
            raise HTTPException(status_code=404, detail="Chat history not found")
        data = load_chat_history(file_path)
        data["chat_id"] = safe_id
        return data

    @app.delete("/api/chats/{chat_id}")
    def remove_chat(chat_id: str) -> dict[str, str]:
        safe_id = Path(chat_id).name
        file_path = WORKSPACE_DIR / "chat-history" / f"chat_history_{safe_id}.json"
        if not file_path.exists():
            raise HTTPException(status_code=404, detail="Chat history not found")
        delete_chat_history(file_path)
        return {"status": "deleted", "chat_id": safe_id}

    @app.post("/api/transcript")
    def export_transcript(req: TranscriptRequest) -> PlainTextResponse:
        md = transcript_as_markdown(
            req.messages,  # type: ignore[arg-type]
            req.username,
            req.model_name,
        )
        return PlainTextResponse(
            content=md,
            media_type="text/markdown",
            headers={"Content-Disposition": 'attachment; filename="kllama-transcript.md"'},
        )

    @app.post("/api/chat/stream")
    def chat_stream(req: ChatStreamRequest) -> StreamingResponse:
        chat_id = req.chat_id or f"{datetime.datetime.now().strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}"
        payload = build_chat_payload(req.messages, req.system_prompt)
        options = model_options(req.temperature, req.top_p, req.max_tokens)

        def event_generator() -> Iterator[str]:
            full_reply = ""
            try:
                if req.model.startswith("[Ollama] "):
                    raw_model = req.model[len("[Ollama] "):]
                    gen = stream_ollama_chat(req.ollama_host, raw_model, payload, options)  # type: ignore[arg-type]
                elif req.model.startswith("[LM Studio] "):
                    raw_model = req.model[len("[LM Studio] "):]
                    gen = stream_lmstudio_chat(req.lmstudio_host, raw_model, payload, options)  # type: ignore[arg-type]
                else:
                    yield f"data: {json.dumps({'error': 'No valid model selected.'})}\n\n"
                    return

                for token in gen:
                    full_reply += token
                    yield f"data: {json.dumps({'token': token})}\n\n"

                updated_messages = list(req.messages) + [{"role": "assistant", "content": full_reply}]
                save_chat_history(
                    updated_messages,
                    req.username,
                    req.model,
                    req.system_prompt,
                    chat_id,
                    WORKSPACE_DIR,
                )
                yield f"data: {json.dumps({'done': True, 'chat_id': chat_id})}\n\n"
            except Exception as exc:
                err_msg = (
                    "Failed to communicate with the local AI server. "
                    f"Please verify that the server is running. (Error: {exc})"
                )
                yield f"data: {json.dumps({'error': err_msg})}\n\n"

        return StreamingResponse(event_generator(), media_type="text/event-stream")

    @app.post("/api/translate/stream")
    def translate_stream(req: TranslateStreamRequest) -> StreamingResponse:
        payload = build_translation_payload(req.text, req.src_lang, req.target_lang, req.tone)
        options: dict[str, float | int] = {"temperature": 0.3}

        def event_generator() -> Iterator[str]:
            try:
                if req.model.startswith("[Ollama] "):
                    raw_model = req.model[len("[Ollama] "):]
                    gen = stream_ollama_chat(req.ollama_host, raw_model, payload, options)
                elif req.model.startswith("[LM Studio] "):
                    raw_model = req.model[len("[LM Studio] "):]
                    gen = stream_lmstudio_chat(req.lmstudio_host, raw_model, payload, options)
                else:
                    yield f"data: {json.dumps({'error': 'No valid model selected.'})}\n\n"
                    return

                for token in gen:
                    yield f"data: {json.dumps({'token': token})}\n\n"
                yield f"data: {json.dumps({'done': True})}\n\n"
            except Exception as exc:
                yield f"data: {json.dumps({'error': f'Translation failed: {exc}'})}\n\n"

        return StreamingResponse(event_generator(), media_type="text/event-stream")

    return app


app = create_app()
