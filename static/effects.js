/**
 * KllamaFX — Interactive Motion & Experimental UI Engine
 * 100% Pure HTML5 Canvas + CSS 3D + SVG Filters (zero external dependencies)
 *
 * Effects included for Kllama:
 *  1. Liquid Cursor Reveal  (SVG turbulence + cursor-tracked spotlight)
 *  2. Click Path Reveal     (radial clip-path expansion from click x,y)
 *  3. Particle Disintegration (Canvas particle burst on delete/clear)
 *  4. 3D Flip Card          (rotateY 180deg telemetry <-> presets)
 *  5. 3D Cylinder Carousel  (3D CSS cylindrical quick-prompt ring)
 *  6. Object Click Momentum (spring-physics impulse on buttons/pills)
 *  7. Hyperspace Tunnel     (radial starfield warp on launch/refresh)
 */
window.KllamaFX = (() => {
  let enabled = true;

  function isEnabled() {
    return enabled;
  }

  function setEnabled(val) {
    enabled = Boolean(val);
    const spotlight = document.getElementById("liquid-spotlight");
    if (spotlight) spotlight.style.display = enabled ? "block" : "none";
  }

  /* ── 1. Liquid Cursor Reveal ─────────────────────────────────────────── */
  function initLiquidCursor() {
    const stage = document.getElementById("welcome-stage");
    const spotlight = document.getElementById("liquid-spotlight");
    if (!stage || !spotlight) return;

    stage.addEventListener("pointermove", (e) => {
      if (!enabled) return;
      const rect = stage.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      spotlight.style.left = `${x}px`;
      spotlight.style.top = `${y}px`;
    });
  }

  /* ── 2. Water Ripple Engine (Clicks & Theme/Mode Wavefront) ─────────── */
  const ripples = [];
  let rippleLoopActive = false;

  function ensureRippleCanvas() {
    let c = document.getElementById("water-ripple-canvas");
    if (!c) {
      c = document.createElement("canvas");
      c.id = "water-ripple-canvas";
      c.setAttribute("aria-hidden", "true");
      Object.assign(c.style, {
        position: "fixed", inset: "0", width: "100%", height: "100%",
        pointerEvents: "none", zIndex: "975",
      });
      document.body.appendChild(c);
    }
    return c;
  }

  function spawnWaterRipple(x, y, maxR = 90, rings = 3, duration = 680, rgb = "99, 102, 241", highlightRgb = "56, 189, 248") {
    if (!enabled) return;
    const now = performance.now();
    for (let i = 0; i < rings; i++) {
      ripples.push({
        x, y, maxR: maxR * (1 - i * 0.14),
        start: now + i * 75,
        duration: duration + i * 90,
        rgb: i % 2 === 0 ? rgb : highlightRgb,
        lineWidth: Math.max(1.2, 2.8 - i * 0.6),
      });
    }
    if (!rippleLoopActive) {
      rippleLoopActive = true;
      requestAnimationFrame(drawRipples);
    }
  }

  function drawRipples(now) {
    const c = ensureRippleCanvas();
    const ctx = c.getContext("2d");
    if (c.width !== window.innerWidth || c.height !== window.innerHeight) {
      c.width = window.innerWidth;
      c.height = window.innerHeight;
    }
    ctx.clearRect(0, 0, c.width, c.height);

    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      if (now < rp.start) continue;
      const t = (now - rp.start) / rp.duration;
      if (t >= 1) {
        ripples.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      const radius = Math.max(1, rp.maxR * ease);
      const alpha = (1 - t) * 0.65;

      const grad = ctx.createRadialGradient(rp.x, rp.y, Math.max(0, radius - 14), rp.x, rp.y, radius + 4);
      grad.addColorStop(0, `rgba(${rp.rgb}, 0)`);
      grad.addColorStop(0.7, `rgba(${rp.rgb}, ${(alpha * 0.35).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${rp.rgb}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, radius + 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(${rp.rgb}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = rp.lineWidth * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (ripples.length > 0) {
      requestAnimationFrame(drawRipples);
    } else {
      ctx.clearRect(0, 0, c.width, c.height);
      rippleLoopActive = false;
    }
  }

  function triggerClickReveal(event, _color, onMidpoint) {
    if (!enabled || !event) {
      if (onMidpoint) onMidpoint();
      return;
    }

    const x = event.clientX ?? window.innerWidth / 2;
    const y = event.clientY ?? window.innerHeight / 2;
    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    spawnWaterRipple(x, y, maxRadius * 0.92, 4, 780, "99, 102, 241", "56, 189, 248");

    if (typeof document.startViewTransition === "function") {
      const vt = document.startViewTransition(() => {
        if (onMidpoint) onMidpoint();
      });
      vt.ready.then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${maxRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 620,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            pseudoElement: "::view-transition-new(root)",
          }
        );
      }).catch(() => {});
      return;
    }

    if (onMidpoint) onMidpoint();
  }

  /* ── 3. Particle Disintegration ──────────────────────────────────────── */
  function disintegrateElement(el) {
    if (!enabled || !el) return;
    const canvas = document.getElementById("particle-canvas");
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const particles = [];
    const count = Math.min(75, Math.max(28, Math.floor((rect.width * rect.height) / 350)));
    const palette = ["#6366f1", "#38bdf8", "#a855f7", "#e2e8f0"];

    for (let i = 0; i < count; i++) {
      particles.push({
        x: rect.left + Math.random() * rect.width,
        y: rect.top + Math.random() * rect.height,
        vx: (Math.random() - 0.5) * 4.5,
        vy: (Math.random() - 0.7) * 4.2,
        size: 2 + Math.random() * 3.5,
        alpha: 1,
        color: palette[i % palette.length],
      });
    }

    function tick() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.08;
        p.alpha -= 0.028;
        if (p.alpha > 0) {
          alive = true;
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      if (alive) {
        requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    requestAnimationFrame(tick);
  }

  /* ── 4. Object Click Momentum + Global Click Water Ripple ───────────── */
  function initClickMomentum() {
    document.addEventListener("pointerdown", (e) => {
      if (!enabled) return;
      spawnWaterRipple(e.clientX, e.clientY, 72, 3, 560, "99, 102, 241", "56, 189, 248");
      const btn = e.target.closest(".momentum-btn");
      if (!btn || btn.disabled) return;
      btn.animate(
        [
          { transform: "scale(1)" },
          { transform: "scale(0.91)" },
          { transform: "scale(1.04)" },
          { transform: "scale(1)" },
        ],
        { duration: 320, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
      );
    });
  }

  /* ── 5. 3D Flip Card ─────────────────────────────────────────────────── */
  function initFlipCards() {
    const container = document.getElementById("model-flip-card");
    if (!container) return;
    container.querySelectorAll("[data-flip-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        container.classList.toggle("flipped");
      });
    });
  }

  /* ── 6. 3D Cylinder Carousel (Scroll-Lock Cycle -> Page Scroll) ──────── */
  function initCylinderCarousel(prompts, onSelectPrompt) {
    const stage = document.getElementById("welcome-stage");
    const cylinder = document.getElementById("carousel-cylinder");
    const prevBtn = document.getElementById("carousel-prev");
    const nextBtn = document.getElementById("carousel-next");
    const progressEl = document.getElementById("carousel-progress");
    const hintEl = document.getElementById("carousel-scroll-hint");
    if (!cylinder || !prompts.length) return;

    let currentIndex = 0;
    let lastWheelAt = 0;
    const total = prompts.length;
    const angleStep = 360 / total;
    const radius = Math.round(165 / Math.tan(Math.PI / total)) + 20;

    cylinder.innerHTML = "";
    if (progressEl) progressEl.innerHTML = "";

    prompts.forEach((item, idx) => {
      const card = document.createElement("div");
      card.className = "carousel-card";
      card.style.transform = `rotateY(${idx * angleStep}deg) translateZ(${radius}px)`;
      card.innerHTML = `
        <div class="carousel-card-tag">${item.tag}</div>
        <div class="carousel-card-title">${item.title}</div>
        <div class="carousel-card-desc">${item.desc}</div>
      `;
      card.addEventListener("click", () => {
        if (onSelectPrompt) onSelectPrompt(item.prompt);
      });
      cylinder.appendChild(card);

      if (progressEl) {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = "carousel-dot";
        dot.title = item.title;
        dot.addEventListener("click", () => {
          currentIndex = idx;
          rotate();
        });
        progressEl.appendChild(dot);
      }
    });

    function rotate() {
      cylinder.style.transform = `translateZ(-${radius}px) rotateY(${-currentIndex * angleStep}deg)`;
      if (progressEl) {
        progressEl.querySelectorAll(".carousel-dot").forEach((d, i) => {
          d.classList.toggle("active", i === currentIndex);
        });
      }
      if (hintEl) {
        hintEl.textContent =
          currentIndex === total - 1
            ? `All ${total} prompts viewed — scroll down to continue ↓`
            : `Scroll to cycle prompts (${currentIndex + 1} / ${total})`;
      }
    }
    rotate();

    prevBtn?.addEventListener("click", () => {
      currentIndex = Math.max(0, currentIndex - 1);
      rotate();
    });
    nextBtn?.addEventListener("click", () => {
      currentIndex = Math.min(total - 1, currentIndex + 1);
      rotate();
    });

    // Capture scroll on welcome-stage until all cards in the cycle are shown
    stage?.addEventListener(
      "wheel",
      (e) => {
        if (Math.abs(e.deltaY) < 4) return;
        const now = performance.now();

        if (e.deltaY > 0 && currentIndex < total - 1) {
          e.preventDefault();
          if (now - lastWheelAt > 200) {
            currentIndex += 1;
            lastWheelAt = now;
            rotate();
          }
        } else if (e.deltaY < 0 && stage.scrollTop <= 2 && currentIndex > 0) {
          e.preventDefault();
          if (now - lastWheelAt > 200) {
            currentIndex -= 1;
            lastWheelAt = now;
            rotate();
          }
        }
      },
      { passive: false }
    );
  }

  /* ── 7. Hyperspace Tunnel (Launch / Refresh Warp) ────────────────────── */
  function triggerHyperspace(durationMs = 950) {
    if (!enabled) return;
    const canvas = document.getElementById("hyperspace-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.classList.add("active");

    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const stars = Array.from({ length: 120 }, () => ({
      x: (Math.random() - 0.5) * canvas.width,
      y: (Math.random() - 0.5) * canvas.height,
      z: Math.random() * canvas.width,
    }));

    const start = performance.now();
    function frame(now) {
      const elapsed = now - start;
      ctx.fillStyle = "rgba(7, 9, 15, 0.25)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      for (const s of stars) {
        s.z -= 28;
        if (s.z <= 1) {
          s.z = canvas.width;
          s.x = (Math.random() - 0.5) * canvas.width;
          s.y = (Math.random() - 0.5) * canvas.height;
        }
        const sx = (s.x / s.z) * cx + cx;
        const sy = (s.y / s.z) * cy + cy;
        const px = (s.x / (s.z + 45)) * cx + cx;
        const py = (s.y / (s.z + 45)) * cy + cy;

        ctx.strokeStyle = "rgba(99, 102, 241, 0.75)";
        ctx.lineWidth = Math.max(0.8, (1 - s.z / canvas.width) * 2.5);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(sx, sy);
        ctx.stroke();
      }

      if (elapsed < durationMs) {
        requestAnimationFrame(frame);
      } else {
        canvas.classList.remove("active");
        setTimeout(() => ctx.clearRect(0, 0, canvas.width, canvas.height), 500);
      }
    }
    requestAnimationFrame(frame);
  }

  /* ── 8. 3D Scroll Depth & Pinch on Message Stream ────────────────────── */
  function initScrollDepth(container) {
    if (!container) return;
    container.addEventListener("scroll", () => {
      if (!enabled) return;
      const cRect = container.getBoundingClientRect();
      const rows = container.querySelectorAll(".msg-row");
      rows.forEach((row) => {
        const r = row.getBoundingClientRect();
        const distFromTop = r.top - cRect.top;
        if (distFromTop < 0) {
          const ratio = Math.min(1, Math.abs(distFromTop) / 140);
          row.classList.add("scroll-pinch");
          row.style.transform = `scale(${1 - ratio * 0.04}) translateZ(${-ratio * 24}px)`;
          row.style.opacity = String(Math.max(0.45, 1 - ratio * 0.45));
        } else {
          row.style.transform = "";
          row.style.opacity = "";
        }
      });
    }, { passive: true });
  }

  return {
    isEnabled,
    setEnabled,
    initLiquidCursor,
    triggerClickReveal,
    disintegrateElement,
    initClickMomentum,
    initFlipCards,
    initCylinderCarousel,
    triggerHyperspace,
    initScrollDepth,
  };
})();
