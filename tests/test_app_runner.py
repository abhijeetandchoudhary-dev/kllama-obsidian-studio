from __future__ import annotations

import os
from pathlib import Path
from typing import Iterator
from unittest.mock import Mock, patch

import app_runner


def test_run_server_uses_active_python_and_uvicorn() -> None:
    app_dir = Path(app_runner.__file__).resolve().parent

    with patch("app_runner.subprocess.Popen") as mocked_popen:
        app_runner.run_server("127.0.0.1", "8000")

    mocked_popen.assert_called_once_with(
        [
            app_runner.sys.executable,
            "-m",
            "uvicorn",
            "server:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8000",
        ],
        cwd=app_dir,
    )


def test_open_in_brave_uses_brave_executable_when_found() -> None:
    with patch("app_runner.find_brave_executable", return_value=r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe"):
        with patch("app_runner.subprocess.Popen") as mocked_popen:
            app_runner.open_in_brave("http://127.0.0.1:8000")

    mocked_popen.assert_called_once_with(
        [r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe", "http://127.0.0.1:8000"]
    )


def test_open_in_brave_falls_back_to_default_browser() -> None:
    with patch("app_runner.find_brave_executable", return_value=None):
        with patch("app_runner.webbrowser.open") as mocked_open:
            app_runner.open_in_brave("http://127.0.0.1:8000")

    mocked_open.assert_called_once_with("http://127.0.0.1:8000")


def test_main_waits_for_server_process() -> None:
    mocked_process = Mock()
    mocked_process.wait.return_value = 0

    with patch.dict(os.environ, {"KLLAMA_NO_BROWSER": "1"}):
        with patch("app_runner.run_server", return_value=mocked_process):
            assert app_runner.main() == 0

    mocked_process.wait.assert_called_once_with()


def test_main_terminates_process_on_keyboard_interrupt() -> None:
    mocked_process = Mock()
    wait_results: Iterator[int | KeyboardInterrupt] = iter([KeyboardInterrupt(), 130])

    def wait_side_effect() -> int:
        result = next(wait_results)
        if isinstance(result, int):
            return result
        raise result

    mocked_process.wait.side_effect = wait_side_effect

    with patch.dict(os.environ, {"KLLAMA_NO_BROWSER": "1"}):
        with patch("app_runner.run_server", return_value=mocked_process):
            assert app_runner.main() == 130

    mocked_process.terminate.assert_called_once_with()
    assert mocked_process.wait.call_count == 2
