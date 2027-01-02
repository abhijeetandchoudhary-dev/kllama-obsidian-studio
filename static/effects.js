/**
 * KllamaFX — 3D Prompt Cylinder Carousel, Preset Flip Card & Smooth Delete Fade
 */
window.KllamaFX = (() => {
  function disintegrateElement(el) {
    if (!el) return;
    el.animate([{ opacity: 1 }, { opacity: 0.25 }], { duration: 160 });
  }

  function initFlipCards() {
    const container = document.getElementById("model-flip-card");
    if (!container) return;
    container.querySelectorAll("[data-flip-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        container.classList.toggle("flipped");
      });
    });
  }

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

  return {
    disintegrateElement,
    initFlipCards,
    initCylinderCarousel,
  };
})();
