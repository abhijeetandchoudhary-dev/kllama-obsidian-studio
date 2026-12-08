/**
 * Kllama — Obsidian Glass Local AI Studio Frontend
 */
(() => {
  const QUICK_PROMPTS = [
    {
      tag: "Tutoring",
      title: "Gradient Descent Intuition",
      desc: "Learn ML intuition with a simple numerical example.",
      prompt: "Teach me the concept of gradient descent like I am new to machine learning. Start with intuition, then give a simple numerical example.",
    },
    {
      tag: "Summarization",
      title: "5-Bullet Key Takeaway",
      desc: "Distill complex topics into crisp student-friendly bullets.",
      prompt: "Explain how Retrieval-Augmented Generation (RAG) works in 5 bullet points for an undergraduate student, with one key takeaway.",
    },
    {
      tag: "Code Review",
      title: "Step-by-Step Python",
      desc: "Analyze runtime edge cases and improve readability.",
      prompt: "Write a clean Python function to stream-parse JSON lines and explain what could go wrong at runtime.",
    },
    {
      tag: "Brainstorming",
      title: "Local LLM Project Ideas",
      desc: "Generate 5 practical GenAI projects with tools & goals.",
      prompt: "I want to design a student project on local LLMs. Give me 5 project ideas with learning goals, required tools, and expected difficulty.",
    },
    {
      tag: "Responsible AI",
      title: "Critical Verification",
      desc: "Checklist for spotting hallucinations and missing evidence.",
      prompt: "Give me a practical checklist for reviewing an LLM-generated answer critically to spot hallucinations and missing evidence.",
    },
    {
      tag: "Privacy",
      title: "Why Local Inference?",
      desc: "Compare local Ollama models vs cloud APIs for data privacy.",
      prompt: "Compare running open-weight LLMs locally with Ollama versus cloud APIs across privacy, latency, and cost.",
    },
  ];

  const state = {
    theme: "dark",
    mode: "chat",
    messages: [{ role: "assistant", content: "How may I assist you?" }],
    currentChatId: null,
    models: [],
    selectedModel: "",
    connected: false,
    isStreaming: false,
    tone: "Neutral",
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);
  const studioShell = $("studio-shell");
  const savedChatsList = $("saved-chats-list");
  const statusPill = $("status-pill");
  const statusText = $("status-text");
  const welcomeStage = $("welcome-stage");
  const messagesContainer = $("messages-container");
  const chatForm = $("chat-form");
  const chatInput = $("chat-input");
  const btnSend = $("btn-send");
  const modelSelect = $("model-select");
  const metricMessages = $("metric-messages");
  const metricModel = $("metric-model");
  const systemPromptEl = $("system-prompt");
  const usernameEl = $("username-input");
  const provOllamaEl = $("prov-ollama");
  const provLmstudioEl = $("prov-lmstudio");
  const ollamaHostEl = $("ollama-host");
  const lmstudioHostEl = $("lmstudio-host");
  const sliderTemp = $("slider-temp");
  const sliderTopP = $("slider-topp");
  const sliderTokens = $("slider-tokens");

  /* ── Lightweight Safe Markdown Renderer ─────────────────────────────── */
  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderMarkdown(text) {
    const escaped = escapeHtml(text || "");
    // Code blocks ```lang ... ```
    let html = escaped.replace(/```(\w*)\n([\s\S]*?)```/g, (_, _lang, code) => {
      return `<pre><code>${code}</code></pre>`;
    });
    // Inline code
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    // Bold & italic
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    // Newlines
    html = html.replace(/\n/g, "<br>");
    return html;
  }

  /* ── API Calls ──────────────────────────────────────────────────────── */
  async function loadConfig() {
    try {
      const res = await fetch("/api/config");
      const cfg = await res.json();
      ollamaHostEl.value = cfg.default_ollama_host;
      lmstudioHostEl.value = cfg.default_lmstudio_host;
      systemPromptEl.value = cfg.default_system_prompt;
    } catch {
      systemPromptEl.value =
        "You are Kllama, a helpful local AI assistant for students, builders, and researchers.";
    }
  }

  async function refreshHealth() {
    const params = new URLSearchParams({
      ollama_enabled: provOllamaEl.checked,
      lmstudio_enabled: provLmstudioEl.checked,
      ollama_host: ollamaHostEl.value.trim(),
      lmstudio_host: lmstudioHostEl.value.trim(),
    });
    try {
      const res = await fetch(`/api/health?${params.toString()}`);
      const data = await res.json();
      state.models = data.models || [];
      state.connected = Boolean(data.connected && state.models.length > 0);
      updateConnectionUI(data);
    } catch {
      state.models = [];
      state.connected = false;
      updateConnectionUI({ connected: false, models: [] });
    }
  }

  function updateConnectionUI(data) {
    modelSelect.innerHTML = "";
    if (state.models.length > 0) {
      for (const m of state.models) {
        const opt = document.createElement("option");
        opt.value = m;
        opt.textContent = m;
        modelSelect.appendChild(opt);
      }
      if (!state.models.includes(state.selectedModel)) {
        const preferred = state.models.find((m) => !m.toLowerCase().includes("embed"));
        state.selectedModel = preferred || state.models[0];
      }
      modelSelect.value = state.selectedModel;
      modelSelect.disabled = false;
    } else {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "No models detected";
      modelSelect.appendChild(opt);
      modelSelect.disabled = true;
      state.selectedModel = "";
    }

    if (state.connected) {
      statusPill.classList.remove("offline");
      statusPill.classList.add("online");
      statusText.textContent = `Connected • ${state.selectedModel}`;
    } else {
      statusPill.classList.remove("online");
      statusPill.classList.add("offline");
      if (!provOllamaEl.checked && !provLmstudioEl.checked) {
        statusText.textContent = "Offline • Enable a provider in Studio Controls";
      } else if (data.ollama_connected || data.lmstudio_connected) {
        statusText.textContent = "Connected • Pull a model (e.g. ollama pull gemma3)";
      } else {
        statusText.textContent = "Offline • Start Ollama or LM Studio";
      }
    }

    metricModel.textContent = state.selectedModel || "Unavailable";
    chatInput.disabled = state.isStreaming;
    chatInput.placeholder = state.connected
      ? "Ask Kllama something... (Enter to send, Shift+Enter for newline)"
      : "Type your prompt... (Start Ollama or LM Studio to send)";
    btnSend.disabled = !state.connected || state.isStreaming;
    updateTranslateButton();
  }

  async function refreshSavedChats() {
    try {
      const res = await fetch("/api/chats");
      const data = await res.json();
      renderSavedChats(data.chats || []);
    } catch {
      savedChatsList.innerHTML = `<div class="empty-hint">Could not load saved chats.</div>`;
    }
  }

  function renderSavedChats(chats) {
    if (!chats.length) {
      savedChatsList.innerHTML = `<div class="empty-hint">No saved chats yet. Start a conversation to save automatically.</div>`;
      return;
    }
    savedChatsList.innerHTML = "";
    for (const chat of chats) {
      const item = document.createElement("div");
      item.className = `chat-item${state.currentChatId === chat.chat_id ? " active" : ""}`;
      let timeLabel = chat.timestamp || "";
      try {
        const dt = new Date(chat.timestamp);
        if (!Number.isNaN(dt.getTime())) {
          timeLabel = dt.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
        }
      } catch {}

      item.innerHTML = `
        <div class="chat-item-meta">
          <div class="chat-item-title">${escapeHtml(timeLabel)}</div>
          <div class="chat-item-model">${escapeHtml(chat.model || "")}</div>
          <div class="chat-item-snippet">${escapeHtml(chat.snippet || "Empty chat")}</div>
        </div>
        <button class="chat-del-btn" title="Delete chat">🗑️</button>
      `;

      item.querySelector(".chat-item-meta").addEventListener("click", () => loadChat(chat.chat_id));
      item.querySelector(".chat-del-btn").addEventListener("click", async (e) => {
        e.stopPropagation();
        window.KllamaFX.disintegrateElement(item);
        await fetch(`/api/chats/${encodeURIComponent(chat.chat_id)}`, { method: "DELETE" });
        if (state.currentChatId === chat.chat_id) {
          state.currentChatId = null;
        }
        setTimeout(refreshSavedChats, 180);
      });
      savedChatsList.appendChild(item);
    }
  }

  async function loadChat(chatId) {
    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}`);
      if (!res.ok) return;
      const data = await res.json();
      state.messages = data.messages || [{ role: "assistant", content: "How may I assist you?" }];
      state.currentChatId = data.chat_id;
      if (data.username) usernameEl.value = data.username;
      if (data.system_prompt) systemPromptEl.value = data.system_prompt;
      if (data.model && state.models.includes(data.model)) {
        state.selectedModel = data.model;
        modelSelect.value = data.model;
      }
      renderMessages();
      refreshSavedChats();
    } catch {}
  }

  /* ── Chat Rendering & Streaming ─────────────────────────────────────── */
  function renderMessages() {
    const hasUserMessage = state.messages.some((m) => m.role === "user");
    welcomeStage.classList.toggle("hidden", hasUserMessage);
    messagesContainer.classList.toggle("empty", !hasUserMessage);

    messagesContainer.innerHTML = "";
    if (hasUserMessage) {
      for (const msg of state.messages) {
        appendMessageBubble(msg.role, msg.content);
      }
    }
    metricMessages.textContent = String(state.messages.length);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }

  function appendMessageBubble(role, content, streaming = false) {
    const row = document.createElement("div");
    row.className = `msg-row ${role}`;
    const avatar = role === "user" ? "👤" : "🦙";
    row.innerHTML = `
      <div class="msg-avatar">${avatar}</div>
      <div class="msg-bubble ${streaming ? "streaming-cursor" : ""}">${renderMarkdown(content)}</div>
    `;
    messagesContainer.appendChild(row);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
    return row.querySelector(".msg-bubble");
  }

  async function sendPrompt(promptText) {
    const text = promptText.trim();
    if (!text || !state.connected || state.isStreaming) return;

    state.isStreaming = true;
    chatInput.disabled = true;
    btnSend.disabled = true;
    chatInput.value = "";
    chatInput.style.height = "auto";

    state.messages.push({ role: "user", content: text });
    renderMessages();

    const assistantBubble = appendMessageBubble("assistant", "", true);
    let fullReply = "";

    try {
      const res = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: state.selectedModel,
          messages: state.messages,
          system_prompt: systemPromptEl.value,
          temperature: parseFloat(sliderTemp.value),
          top_p: parseFloat(sliderTopP.value),
          max_tokens: parseInt(sliderTokens.value, 10),
          username: usernameEl.value.trim() || "Student",
          chat_id: state.currentChatId,
          ollama_host: ollamaHostEl.value.trim(),
          lmstudio_host: lmstudioHostEl.value.trim(),
        }),
      });

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const block of lines) {
          if (!block.startsWith("data: ")) continue;
          const payload = JSON.parse(block.slice(6));
          if (payload.token) {
            fullReply += payload.token;
            assistantBubble.innerHTML = renderMarkdown(fullReply);
            messagesContainer.scrollTop = messagesContainer.scrollHeight;
          }
          if (payload.error) {
            fullReply = payload.error;
            assistantBubble.innerHTML = renderMarkdown(fullReply);
          }
          if (payload.done && payload.chat_id) {
            state.currentChatId = payload.chat_id;
          }
        }
      }
    } catch (err) {
      fullReply = `Connection error: ${err.message}`;
      assistantBubble.innerHTML = renderMarkdown(fullReply);
    } finally {
      assistantBubble.classList.remove("streaming-cursor");
      state.messages.push({ role: "assistant", content: fullReply });
      metricMessages.textContent = String(state.messages.length);
      state.isStreaming = false;
      chatInput.disabled = !state.connected;
      btnSend.disabled = !state.connected;
      chatInput.focus();
      refreshSavedChats();
    }
  }

  /* ── Translator ─────────────────────────────────────────────────────── */
  function updateTranslateButton() {
    const srcText = $("trans-src-text").value;
    $("trans-char-count").textContent = `${srcText.length} / 5000`;
    $("trans-submit-btn").disabled = !state.connected || !srcText.trim();
    $("trans-swap-btn").disabled = $("trans-src-lang").value === "Detect Language";
  }

  async function runTranslation() {
    const srcText = $("trans-src-text").value.trim();
    if (!srcText || !state.connected) return;

    const tgtEl = $("trans-tgt-text");
    const submitBtn = $("trans-submit-btn");
    tgtEl.value = "";
    submitBtn.disabled = true;

    try {
      const res = await fetch("/api/translate/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: state.selectedModel,
          text: srcText,
          src_lang: $("trans-src-lang").value,
          target_lang: $("trans-tgt-lang").value,
          tone: state.tone,
          ollama_host: ollamaHostEl.value.trim(),
          lmstudio_host: lmstudioHostEl.value.trim(),
        }),
      });
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";
        for (const block of lines) {
          if (!block.startsWith("data: ")) continue;
          const payload = JSON.parse(block.slice(6));
          if (payload.token) tgtEl.value += payload.token;
          if (payload.error) tgtEl.value = payload.error;
        }
      }
    } catch (err) {
      tgtEl.value = `Translation failed: ${err.message}`;
    } finally {
      updateTranslateButton();
    }
  }

  function autoResizeChatInput() {
    chatInput.style.height = "auto";
    chatInput.style.height = `${Math.max(44, Math.min(chatInput.scrollHeight, 200))}px`;
  }

  /* ── Event Bindings ─────────────────────────────────────────────────── */
  function bindEvents() {
    $("toggle-left-rail").addEventListener("click", () => {
      studioShell.classList.toggle("left-collapsed");
    });
    $("toggle-right-drawer").addEventListener("click", () => {
      studioShell.classList.toggle("right-collapsed");
    });

    $("toggle-fx").addEventListener("click", (e) => {
      const next = !window.KllamaFX.isEnabled();
      window.KllamaFX.setEnabled(next);
      e.currentTarget.classList.toggle("active", next);
      e.currentTarget.textContent = next ? "✨ FX On" : "✨ FX Off";
    });

    $("toggle-theme").addEventListener("click", (e) => {
      const nextTheme = state.theme === "dark" ? "light" : "dark";
      const overlayColor = nextTheme === "light" ? "rgba(241, 245, 249, 0.9)" : "rgba(7, 9, 15, 0.9)";
      window.KllamaFX.triggerClickReveal(e, overlayColor, () => {
        state.theme = nextTheme;
        document.documentElement.setAttribute("data-theme", nextTheme);
        e.currentTarget.textContent = nextTheme === "dark" ? "☀️" : "🌙";
      });
    });

    // Mode switcher with Click Path Reveal
    document.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const mode = btn.dataset.mode;
        if (mode === state.mode) return;
        window.KllamaFX.triggerClickReveal(e, "rgba(99, 102, 241, 0.25)", () => {
          state.mode = mode;
          document.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
          $("view-chat").classList.toggle("active", mode === "chat");
          $("view-translator").classList.toggle("active", mode === "translator");
        });
      });
    });

    // New Chat / Clear Chat
    function resetChat(withParticles = false) {
      if (withParticles && state.messages.some((m) => m.role === "user")) {
        window.KllamaFX.disintegrateElement(messagesContainer);
      }
      state.messages = [{ role: "assistant", content: "How may I assist you?" }];
      state.currentChatId = null;
      renderMessages();
      refreshSavedChats();
    }
    $("btn-new-chat").addEventListener("click", () => resetChat(false));
    $("btn-clear-chat").addEventListener("click", () => resetChat(true));

    // Chat form
    chatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      sendPrompt(chatInput.value);
    });
    chatInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendPrompt(chatInput.value);
      }
    });
    chatInput.addEventListener("input", autoResizeChatInput);

    // Providers & Model controls
    provOllamaEl.addEventListener("change", () => {
      ollamaHostEl.classList.toggle("hidden", !provOllamaEl.checked);
      refreshHealth();
    });
    provLmstudioEl.addEventListener("change", () => {
      lmstudioHostEl.classList.toggle("hidden", !provLmstudioEl.checked);
      refreshHealth();
    });
    modelSelect.addEventListener("change", () => {
      state.selectedModel = modelSelect.value;
      metricModel.textContent = state.selectedModel || "Unavailable";
      if (state.connected) statusText.textContent = `Connected • ${state.selectedModel}`;
    });
    $("btn-refresh-models").addEventListener("click", () => {
      window.KllamaFX.triggerHyperspace(750);
      refreshHealth();
    });

    // Sliders & Presets
    sliderTemp.addEventListener("input", () => ($("val-temp").textContent = sliderTemp.value));
    sliderTopP.addEventListener("input", () => ($("val-topp").textContent = sliderTopP.value));
    sliderTokens.addEventListener("input", () => ($("val-tokens").textContent = sliderTokens.value));

    document.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        sliderTemp.value = btn.dataset.temp;
        sliderTopP.value = btn.dataset.topp;
        $("val-temp").textContent = sliderTemp.value;
        $("val-topp").textContent = sliderTopP.value;
      });
    });

    // Download transcript
    $("btn-download-transcript").addEventListener("click", async () => {
      const res = await fetch("/api/transcript", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: state.messages,
          username: usernameEl.value.trim() || "Student",
          model_name: state.selectedModel || "Not selected",
        }),
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "kllama-transcript.md";
      a.click();
      URL.revokeObjectURL(url);
    });

    // Translator bindings
    document.querySelectorAll(".tone-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        state.tone = pill.dataset.tone;
        document.querySelectorAll(".tone-pill").forEach((p) => p.classList.toggle("active", p === pill));
      });
    });
    $("trans-src-text").addEventListener("input", updateTranslateButton);
    $("trans-src-lang").addEventListener("change", updateTranslateButton);
    $("trans-swap-btn").addEventListener("click", () => {
      const src = $("trans-src-lang");
      const tgt = $("trans-tgt-lang");
      if (src.value === "Detect Language") return;
      const tmp = src.value;
      src.value = tgt.value;
      tgt.value = tmp;
      updateTranslateButton();
    });
    $("trans-clear-btn").addEventListener("click", () => {
      $("trans-src-text").value = "";
      $("trans-tgt-text").value = "";
      updateTranslateButton();
    });
    $("trans-copy-btn").addEventListener("click", () => {
      const val = $("trans-tgt-text").value;
      if (val) navigator.clipboard?.writeText(val);
    });
    $("trans-submit-btn").addEventListener("click", runTranslation);
  }

  /* ── Init ───────────────────────────────────────────────────────────── */
  async function init() {
    bindEvents();
    window.KllamaFX.initLiquidCursor();
    window.KllamaFX.initClickMomentum();
    window.KllamaFX.initFlipCards();
    window.KllamaFX.initScrollDepth(messagesContainer);
    window.KllamaFX.initCylinderCarousel(QUICK_PROMPTS, (prompt) => {
      if (state.connected) {
        sendPrompt(prompt);
      } else {
        chatInput.value = prompt;
        autoResizeChatInput();
      }
    });
    window.KllamaFX.triggerHyperspace(950);

    await loadConfig();
    await refreshHealth();
    await refreshSavedChats();
    renderMessages();

    // Auto-check connection every 5s while offline so starting Ollama connects seamlessly
    setInterval(() => {
      if (!state.connected && !state.isStreaming) {
        refreshHealth();
      }
    }, 5000);
  }

  init();
})();
