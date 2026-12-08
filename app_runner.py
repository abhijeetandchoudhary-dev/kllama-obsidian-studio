from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
import webbrowser
from pathlib import Path


DEFAULT_HOST = os.getenv("KLLAMA_HOST", "127.0.0.1")
DEFAULT_PORT = os.getenv("KLLAMA_PORT", "8000")

BRAVE_CANDIDATE_PATHS = (
    r"%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe",
    r"%ProgramFiles(x86)%\BraveSoftware\Brave-Browser\Application\brave.exe",
    r"%LOCALAPPDATA%\BraveSoftware\Brave-Browser\Application\brave.exe",
)


def find_brave_executable() -> str | None:
    custom = os.getenv("KLLAMA_BROWSER", "").strip()
    if custom and Path(custom).is_file():
        return custom

    for name in ("brave", "brave-browser", "brave.exe"):
        found = shutil.which(name)
        if found:
            return found

    for template in BRAVE_CANDIDATE_PATHS:
        expanded = os.path.expandvars(template)
        if Path(expanded).is_file():
            return expanded

    return None


def open_in_brave(url: str) -> None:
    brave_exe = find_brave_executable()
    if brave_exe:
        subprocess.Popen([brave_exe, url])
    else:
        webbrowser.open(url)


def run_server(host: str = DEFAULT_HOST, port: str = DEFAULT_PORT) -> subprocess.Popen[bytes]:
    app_dir = Path(__file__).resolve().parent
    return subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "server:app",
            "--host",
            host,
            "--port",
            str(port),
        ],
        cwd=app_dir,
    )


def main() -> int:
    url = f"http://{DEFAULT_HOST}:{DEFAULT_PORT}"
    print(f"Starting Kllama Obsidian Studio at {url} ...")
    process = run_server()
    try:
        if os.getenv("KLLAMA_NO_BROWSER", "0") != "1":
            time.sleep(1.2)
            open_in_brave(url)
        return process.wait()
    except KeyboardInterrupt:
        process.terminate()
        return process.wait()


if __name__ == "__main__":
    raise SystemExit(main())
