# Kllama — Obsidian Glass Local AI Studio

A privacy-first, local-first AI chat and translation studio built with **FastAPI**, **Uvicorn**, and a custom **Obsidian Glass SPA** on top of **Ollama** and **LM Studio**.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

**Author:** Abhijeet ([@abhijeetandchoudhary-dev](https://github.com/abhijeetandchoudhary-dev))

## Features

- **Obsidian Glass 3-Pane Workspace**: Collapsible Left History Rail, Center Chat & Translator Stage, and Right Studio Controls Drawer (Dark & Light themes).
- **Local AI Providers**: Real-time SSE token streaming from **Ollama** (`localhost:11434`, proxy-safe `trust_env=False`) and **LM Studio** (`localhost:1234`), preferring chat models like `llama3.2:1b`.
- **Instant Language Translator**: 5 languages + auto-detect with `Neutral`, `Casual`, and `Formal` tone controls.
- **Persistent Chat History & Export**: Saves conversations locally under `chat-history/` (git-ignored) and exports transcripts as Markdown (`.md`).
- **Interactive Motion FX (toggleable)**:
  - **Water Ripple VFX** on clicks and Dark ↔ Light / mode transitions (`document.startViewTransition` + concentric ripple canvas).
  - **3D Cylinder Carousel** with scroll-to-cycle quick-start prompts.
  - **Liquid Cursor Reveal**, **Particle Disintegration**, **3D Flip Card** (Telemetry ↔ Quick Presets), **Object Click Momentum**, **3D Scroll Depth**, and **Hyperspace Tunnel**.
- **Brave Browser Launcher**: `app_runner.py` launches Uvicorn and automatically opens `http://127.0.0.1:8000` in Brave Browser.

## Quick Start

1. Install and start [Ollama](https://ollama.com/), then pull a lightweight chat model:
   ```powershell
   ollama pull llama3.2:1b
   ```
2. Clone and set up the Python environment:
   ```powershell
   git clone https://github.com/abhijeetandchoudhary-dev/kllama-obsidian-studio.git
   cd kllama-obsidian-studio
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```
3. Run the application:
   ```powershell
   python app_runner.py
   ```
4. Run the automated test suite:
   ```powershell
   python -m pytest tests -v
   ```
