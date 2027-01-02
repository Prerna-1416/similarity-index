/*
 * Seasonal canvas backdrop and the winter "snow catcher" mini-game.
 *
 * Month ranges are decided on the server: March-May = spring sunlight and
 * petals, June-August = summer sunlight, September = autumn leaves, and
 * October-February = light snowfall. In winter, snowflakes can be tapped to
 * fill the snow pile in the corner; when it is full, tapping the pile clears
 * it with a burst and a "Snow cleared!" heading.
 */
(() => {
  const canvas = document.getElementById("weather-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const season = document.body.dataset.season || "spring";
  const isWinter = season === "winter";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TAU = Math.PI * 2;

  const game = document.getElementById("weather-game");
  const pileButton = document.getElementById("snow-pile");
  const pileCount = document.getElementById("pile-count");
  const pileFill = document.getElementById("pile-meter-fill");
  const gameHeading = document.getElementById("game-heading");
  const gameHint = document.getElementById("game-hint");
  const gameToggle = document.getElementById("game-toggle");
  const gameToggleIcon = document.getElementById("game-toggle-icon");
  const gamePop = document.getElementById("game-pop");
  const toast = document.getElementById("weather-toast");

  const GOAL = 12;
  const COLLAPSE_KEY = "similarity-index:snow-game-collapsed";
  let collected = 0;
  let pileReady = false;

  const COUNTS = {
    spring: { desktop: 32, mobile: 17, still: 16 },
    summer: { desktop: 38, mobile: 19, still: 18 },
    autumn: { desktop: 30, mobile: 17, still: 16 },
    winter: { desktop: 46, mobile: 26, still: 28 },
  };

  const PETAL_COLORS = ["#f1b9b3", "#f6d4ca", "#e8a6aa", "#f9e2cf", "#edc6b8"];
  const LEAF_COLORS = ["#c46f38", "#aa4f2c", "#d49a45", "#98572d", "#d8a25d", "#bf6a31"];
  const MOTE_COLORS = ["#dfa64e", "#edc477", "#f6dda3", "#d7953e"];
  const SNOW_PUFF_COLORS = ["#ffffff", "#d9e6f2", "#b7cfe4", "#8fb0ce"];

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = (items) => items[Math.floor(Math.random() * items.length)];

  let width = 0;
  let height = 0;
  let dpr = 1;
  let particles = [];
  let bursts = [];
  let rafId = 0;
  let running = false;
  let lastTime = 0;
  let resizeTimer = 0;
  let popTimer = 0;
  let popHideTimer = 0;
  let toastTimer = 0;

  /* ---------- Particle factories ---------- */

  function createSnow(randomY) {
    const crystal = Math.random() < 0.34;
    const radius = crystal ? rand(1.7, 3.1) : rand(0.9, 2.5);
    return {
      kind: "snow",
      x: rand(-10, width + 10),
      y: randomY ? rand(8, height - 8) : rand(-height * 0.22 - 20, -10),
      r: radius,
      vy: rand(14, 34) + radius * 2,
      vx: rand(-11, 9),
      sway: rand(7, 19),
      phase: rand(0, TAU),
      speed: rand(0.45, 1.05),
      rot: rand(0, TAU),
      vr: rand(-0.55, 0.55),
      alpha: rand(0.68, 0.98),
      crystal,
      arm: crystal ? rand(1.5, 2.3) : 0,
    };
  }

  function createPetal(randomY) {
    return {
      kind: "petal",
      x: rand(-20, width + 20),
      y: randomY ? rand(-10, height) : rand(-height * 0.3 - 20, -15),
      size: rand(4.2, 8.5),
      vy: rand(18, 38),
      vx: rand(-12, 16),
      sway: rand(10, 25),
      phase: rand(0, TAU),
      speed: rand(0.6, 1.25),
      rot: rand(0, TAU),
      vr: rand(-1.05, 1.05),
      alpha: rand(0.5, 0.86),
      color: pick(PETAL_COLORS),
    };
  }

  function createLeaf(randomY) {
    return {
      kind: "leaf",
      x: rand(-20, width + 20),
      y: randomY ? rand(-10, height) : rand(-height * 0.3 - 20, -15),
      size: rand(5.5, 11),
      vy: rand(26, 48),
      vx: rand(-16, 12),
      sway: rand(14, 34),
      phase: rand(0, TAU),
      speed: rand(0.55, 1.2),
      rot: rand(0, TAU),
      vr: rand(-1.4, 1.4),
      alpha: rand(0.52, 0.86),
      color: pick(LEAF_COLORS),
    };
  }

  function createMote(randomY) {
    return {
      kind: "mote",
      x: rand(0, width),
      y: randomY ? rand(0, height) : rand(-height * 0.15, height),
      r: rand(1.3, 3.6),
      vy: rand(-9, -2.5),
      vx: rand(-5, 10),
      sway: rand(4, 12),
      phase: rand(0, TAU),
      speed: rand(0.35, 0.85),
      alpha: rand(0.26, 0.66),
      color: pick(MOTE_COLORS),
    };
  }

  function createParticle(randomY) {
    if (season === "winter") return createSnow(randomY);
    if (season === "autumn") return createLeaf(randomY);
    if (season === "summer") return createMote(randomY);
    return createPetal(randomY);
  }

  function particleCount() {
    const config = COUNTS[season] || COUNTS.spring;
    if (reduceMotion) return config.still;
    return width < 720 ? config.mobile : config.desktop;
  }

  function initParticles() {
    particles = [];
    bursts = [];
    const count = particleCount();
    for (let index = 0; index < count; index += 1) {
      // Start with particles scattered across the whole viewport so the scene
      // is already full on load, even in static (reduced-motion) mode.
      particles.push(createParticle(true));
    }
  }

  /* ---------- Drawing ---------- */

  function drawSnow(particle) {
    const { x, y, r, rot, alpha, crystal } = particle;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);

    if (!crystal) {
      ctx.shadowColor = "rgba(255, 255, 255, 0.95)";
      ctx.shadowBlur = 6;
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.15, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = `rgba(109, 142, 178, ${alpha * 0.62})`;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    } else {
      const long = r * 2.7;
      const branch = r * 1.05;
      ctx.shadowColor = "rgba(255, 255, 255, 0.95)";
      ctx.shadowBlur = 5;
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = 1.15;
      ctx.lineCap = "round";
      for (let arm = 0; arm < 3; arm += 1) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(0, -long);
        ctx.lineTo(0, long);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, -long * 0.62);
        ctx.lineTo(branch, -long * 0.62 - branch);
        ctx.moveTo(0, -long * 0.62);
        ctx.lineTo(-branch, -long * 0.62 - branch);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.strokeStyle = `rgba(105, 139, 176, ${alpha * 0.55})`;
      ctx.lineWidth = 0.85;
      for (let arm = 0; arm < 3; arm += 1) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(0, -long);
        ctx.lineTo(0, long);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  function drawPetal(particle) {
    const { x, y, size, rot, alpha, color } = particle;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-size, 0);
    ctx.bezierCurveTo(-size * 0.45, -size * 0.92, size * 0.5, -size * 0.8, size, 0);
    ctx.bezierCurveTo(size * 0.45, size * 0.72, -size * 0.35, size * 0.68, -size, 0);
    ctx.fill();

    ctx.globalAlpha = alpha * 0.55;
    ctx.strokeStyle = "#fffaf2";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-size * 0.62, 0);
    ctx.quadraticCurveTo(0, -size * 0.16, size * 0.65, 0);
    ctx.stroke();
    ctx.restore();
  }

  function drawLeaf(particle) {
    const { x, y, size, rot, alpha, color } = particle;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-size * 1.1, 0);
    ctx.bezierCurveTo(-size * 0.45, -size * 0.9, size * 0.55, -size * 0.65, size * 1.1, 0);
    ctx.bezierCurveTo(size * 0.55, size * 0.64, -size * 0.35, size * 0.86, -size * 1.1, 0);
    ctx.fill();

    ctx.globalAlpha = alpha * 0.62;
    ctx.strokeStyle = "#fff3df";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-size * 1.15, 0);
    ctx.quadraticCurveTo(0, -size * 0.08, size * 0.95, 0);
    ctx.moveTo(-size * 0.1, 0);
    ctx.lineTo(size * 0.28, -size * 0.35);
    ctx.moveTo(-size * 0.1, 0);
    ctx.lineTo(size * 0.28, size * 0.35);
    ctx.stroke();
    ctx.restore();
  }

  function drawMote(particle) {
    const { x, y, r, alpha, phase, color } = particle;
    const pulse = 0.62 + 0.38 * Math.sin(phase * 1.3);
    ctx.save();
    ctx.globalAlpha = alpha * pulse;
    ctx.fillStyle = color;
    ctx.shadowColor = "rgba(255, 231, 172, 0.9)";
    ctx.shadowBlur = r * 4;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawBurst(burst) {
    const progress = clamp(burst.life / burst.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = progress;
    ctx.fillStyle = burst.color;
    ctx.shadowColor = "rgba(255, 255, 255, 0.8)";
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.arc(burst.x, burst.y, burst.r * (0.5 + progress * 0.5), 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);

    for (const particle of particles) {
      if (particle.kind === "snow") drawSnow(particle);
      else if (particle.kind === "petal") drawPetal(particle);
      else if (particle.kind === "leaf") drawLeaf(particle);
      else drawMote(particle);
    }

    for (const burst of bursts) drawBurst(burst);
  }

  /* ---------- Motion ---------- */

  function updateParticle(particle, dt) {
    particle.phase += particle.speed * dt;
    particle.x += (particle.vx + Math.sin(particle.phase) * particle.sway) * dt;
    particle.y += particle.vy * dt;
    particle.rot += particle.vr * dt;

    if (particle.kind === "snow") {
      if (particle.y > height + 20 || particle.x < -32 || particle.x > width + 32) {
        Object.assign(particle, createSnow(false));
      }
      return;
    }

    if (particle.kind === "mote") {
      if (particle.y < -18) {
        Object.assign(particle, createMote(true));
        particle.y = height + 12;
      }
      if (particle.x > width + 24) particle.x = -12;
      else if (particle.x < -24) particle.x = width + 12;
      return;
    }

    if (particle.y > height + 28) {
      Object.assign(particle, createParticle(false));
      return;
    }
    if (particle.x > width + 36) particle.x = -28;
    else if (particle.x < -36) particle.x = width + 28;
  }

  function updateBursts(dt) {
    for (const burst of bursts) {
      burst.life -= dt;
      burst.x += burst.vx * dt;
      burst.y += burst.vy * dt;
      burst.vy += 150 * dt;
      burst.vx *= 0.985;
    }
    bursts = bursts.filter((burst) => burst.life > 0);
  }

  function frame(now) {
    rafId = 0;
    if (!running) return;

    const dt = clamp((now - lastTime) / 1000, 0.001, 0.034);
    lastTime = now;

    for (const particle of particles) updateParticle(particle, dt);
    updateBursts(dt);
    draw();

    rafId = window.requestAnimationFrame(frame);
  }

  function start() {
    if (reduceMotion || running || !particles.length) return;
    running = true;
    lastTime = performance.now();
    rafId = window.requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function spawnBurst(x, y, count, energy = 1) {
    if (reduceMotion) return;
    for (let index = 0; index < count; index += 1) {
      const angle = rand(0, TAU);
      const speed = rand(24, 88) * energy;
      const maxLife = rand(0.38, 0.9);
      bursts.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(12, 46) * energy,
        r: rand(1.3, 3.4),
        color: pick(SNOW_PUFF_COLORS),
        life: maxLife,
        maxLife,
      });
    }
  }

  /* ---------- Snow catcher game ---------- */

  function showToast(message) {
    if (!toast) return;
    window.clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add("is-visible");
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2800);
  }

  function showGamePop() {
    if (!gamePop) return;
    window.clearTimeout(popTimer);
    window.clearTimeout(popHideTimer);
    gamePop.hidden = false;
    gamePop.classList.remove("is-visible", "is-leaving");
    // Force a reflow so the pop animation restarts on every clear.
    void gamePop.offsetWidth;
    gamePop.classList.add("is-visible");

    popTimer = window.setTimeout(() => {
      gamePop.classList.remove("is-visible");
      gamePop.classList.add("is-leaving");
      popHideTimer = window.setTimeout(() => {
        gamePop.hidden = true;
        gamePop.classList.remove("is-leaving");
      }, 320);
    }, 2350);
  }

  function updateGameUI({ bump = false, fresh = false } = {}) {
    const ratio = clamp(collected / GOAL, 0, 1);

    if (game) {
      game.style.setProperty("--pile", ratio.toFixed(3));
      game.classList.toggle("is-ready", pileReady);
    }
    if (pileFill) pileFill.style.width = `${Math.round(ratio * 100)}%`;
    if (pileCount) pileCount.textContent = `${collected} / ${GOAL}`;

    if (pileButton) {
      pileButton.classList.toggle("is-ready", pileReady);
      pileButton.setAttribute(
        "aria-label",
        pileReady
          ? "Clear the full snow pile"
          : `Snow pile with ${collected} of ${GOAL} snowflakes. Activate to add snow.`
      );
      if (bump) {
        pileButton.classList.remove("is-bump");
        void pileButton.offsetWidth;
        pileButton.classList.add("is-bump");
      }
    }

    if (gameHeading && gameHint) {
      if (fresh) {
        gameHeading.textContent = "Fresh snowfall";
        gameHint.textContent = "Tap falling flakes to pack a new pile.";
      } else if (pileReady) {
        gameHeading.textContent = "Pile ready!";
        gameHint.textContent = "Tap the snow pile to clear it.";
      } else if (collected === 0) {
        gameHeading.textContent = "Snow catcher";
        gameHint.textContent = "Tap falling flakes to pack the pile.";
      } else {
        const left = GOAL - collected;
        gameHeading.textContent = "Snow catcher";
        gameHint.textContent = `${left} more flake${left === 1 ? "" : "s"} to fill the pile.`;
      }
    }
  }

  function addToPile(amount = 1) {
    if (pileReady) return;
    collected = Math.min(GOAL, collected + amount);

    if (collected >= GOAL) {
      pileReady = true;
      updateGameUI();
      showToast("Pile ready! Tap the snow pile to clear it.");
    } else {
      updateGameUI({ bump: true });
    }
  }

  function collectFlake(flake) {
    if (pileReady) return false;

    spawnBurst(flake.x, flake.y, 7, 0.85);
    Object.assign(flake, reduceMotion ? createSnow(true) : createSnow(false));
    addToPile(1);
    if (reduceMotion) draw();
    return true;
  }

  function clearPile() {
    if (!pileReady) return;
    const rect = pileButton ? pileButton.getBoundingClientRect() : null;

    pileReady = false;
    collected = 0;
    if (pileButton) {
      pileButton.classList.remove("is-ready", "is-bump");
      pileButton.classList.add("is-clearing");
    }
    if (game) game.classList.remove("is-ready");

    if (rect) {
      spawnBurst(rect.left + rect.width / 2, rect.top + rect.height * 0.38, 46, 1.75);
    }
    showGamePop();
    updateGameUI({ fresh: true });

    window.setTimeout(() => {
      if (pileButton) pileButton.classList.remove("is-clearing");
    }, 360);
  }

  if (pileButton) {
    pileButton.addEventListener("animationend", () => pileButton.classList.remove("is-bump"));

    pileButton.addEventListener("click", () => {
      if (!isWinter) return;
      if (pileReady) {
        clearPile();
      } else {
        // Keyboard and touch users can also tap the pile itself to add snow.
        const rect = pileButton.getBoundingClientRect();
        spawnBurst(rect.left + rect.width / 2, rect.top + rect.height * 0.4, 5, 0.55);
        addToPile(1);
      }
    });
  }

  function setCollapsed(collapsed, { persist = true } = {}) {
    if (!game) return;
    game.classList.toggle("is-collapsed", collapsed);
    if (gameToggle) {
      gameToggle.setAttribute("aria-expanded", String(!collapsed));
      const label = collapsed ? "Expand snow game" : "Minimize snow game";
      gameToggle.setAttribute("aria-label", label);
      gameToggle.title = label;
    }
    if (gameToggleIcon) gameToggleIcon.textContent = collapsed ? "+" : "\u2212";
    if (persist) {
      try {
        window.localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
      } catch (_error) {
        // Storage may be unavailable in private browsing; collapsing still works.
      }
    }
  }

  function readCollapsedPreference() {
    try {
      return window.localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch (_error) {
      return false;
    }
  }

  if (gameToggle) {
    gameToggle.addEventListener("click", () => {
      setCollapsed(!game.classList.contains("is-collapsed"));
    });
  }

  const IGNORE_SELECTOR = [
    "button",
    "a",
    "input",
    "label",
    "select",
    "textarea",
    "summary",
    "form",
    "[role='button']",
    ".weather-game",
    ".game-pop",
    ".file-list",
    ".matrix-scroll",
    ".pair-list",
    // Opaque winter cards own their click-to-clear-snow interaction; a flake
    // behind one of these surfaces is not visible or catchable there.
    ".panel",
    ".result-spotlight",
    ".stat",
    ".info-steps article",
  ].join(", ");

  function onPointerDown(event) {
    if (!isWinter || pileReady || event.button !== 0) return;
    if (!(event.target instanceof Element) || event.target.closest(IGNORE_SELECTOR)) return;

    const x = event.clientX;
    const y = event.clientY;
    let nearest = null;
    let nearestDistance = Infinity;

    for (const particle of particles) {
      if (particle.kind !== "snow") continue;
      const dx = particle.x - x;
      const dy = particle.y - y;
      const reach = Math.max(30, particle.r * 6 + 12);
      const distance = dx * dx + dy * dy;
      if (distance <= reach * reach && distance < nearestDistance) {
        nearest = particle;
        nearestDistance = distance;
      }
    }

    if (nearest) collectFlake(nearest);
  }

  /* ---------- Sizing and lifecycle ---------- */

  function resize() {
    width = document.documentElement.clientWidth || window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    initParticles();
    draw();

    if (!reduceMotion && !document.hidden) start();
  }

  function onResize() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(resize, 140);
  }

  if (isWinter && game) {
    game.hidden = false;
    setCollapsed(readCollapsedPreference(), { persist: false });
    updateGameUI();
  }

  window.addEventListener("resize", onResize, { passive: true });
  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else if (!reduceMotion) start();
  });

  resize();
})();
