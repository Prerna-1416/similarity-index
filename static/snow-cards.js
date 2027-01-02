/*
 * Interactive winter snow for content cards.
 *
 * Every card gets its own transparent canvas along the top edge. Snow is
 * painted from a sculpted 3D snow texture masked by a small density field:
 *   - time grows the cap from a thin frost line into a thick snow bank,
 *   - moving the pointer through the snow erases a soft trail along the cursor
 *     (and drops little snow crumbs) while the erased mask slowly refills,
 *   - clicking the card breaks the cap into strips that slide and fall away
 *     with a particle burst, then the card's snow regrows after a short pause.
 *
 * Only winter renders this layer. A CSS pseudo-element cap remains as a no-JS
 * fallback until the first frame is ready, and reduced-motion users get the
 * same snow without falling animation or continuous growth.
 */
(() => {
  const body = document.body;
  if (!body || body.dataset.season !== "winter") return;

  const textureUrl = body.dataset.snowTexture || "/static/snow-cap.svg";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const elements = Array.from(
    document.querySelectorAll(".panel, .result-spotlight, .stat, .info-steps article")
  );
  if (!elements.length) return;

  const TAU = Math.PI * 2;
  const LAYER_HEIGHT = 48;
  const CELL = 3;
  const CENTER_Y = 17.5;
  const TILE_H = 34;
  const TILE_W = 255;
  const GROW_MS = 19000;
  const START_GROWTH = 0.56;
  const PAUSE_MS = 850;
  const REFILL_TAU = 4.2;
  const BRUSH_INNER = 12;
  const BRUSH_OUTER = 38;
  const BRUSH_ZONE_Y = 36;
  const FRAME_INTERVAL = 1000 / 30;
  const MAX_PARTICLES = 420;
  const SNOW_COLORS = ["#ffffff", "#f7fbff", "#e8f3ff", "#d5e8fb", "#bfdcf5"];
  const IGNORE_CLICK = [
    "button",
    "a",
    "input",
    "label",
    "select",
    "textarea",
    "summary",
    "[role='button']",
    ".dropzone",
    ".matrix-scroll",
    ".weather-game",
  ].join(", ");

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = (items) => items[Math.floor(Math.random() * items.length)];

  function smoothstep(edge0, edge1, value) {
    if (edge0 === edge1) return value < edge0 ? 0 : 1;
    const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function hash(n) {
    const value = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return value - Math.floor(value);
  }

  let cards = [];
  let seedCounter = 0;
  let snowImage = null;
  let textureReady = false;
  let textureFailed = false;

  let overlayCanvas = null;
  let overlayCtx = null;
  let overlayW = 0;
  let overlayH = 0;
  let overlayDpr = 1;
  let particles = [];
  let sheets = [];

  let rafId = 0;
  let lastTick = 0;
  let resizeTimer = 0;
  let layoutFrame = 0;

  /* ---------- Snow texture ---------- */

  function paintTexture(card) {
    const { tctx, texture, dpr, w } = card;
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.clearRect(0, 0, texture.width, texture.height);
    if (!textureReady) return;

    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const tileW = Math.round(TILE_W * (0.95 + 0.1 * hash(card.seed * 3.1 + 2)));
    const offset = Math.round(hash(card.seed * 5.3 + 7) * tileW);
    for (let x = -offset; x < w + tileW; x += tileW) {
      tctx.drawImage(snowImage, x, 0, tileW, TILE_H);
    }
  }

  /* ---------- Card canvases ---------- */

  function createCard(el) {
    const canvas = document.createElement("canvas");
    canvas.className = "snow-layer";
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    el.appendChild(canvas);

    const now = performance.now();
    return {
      el,
      canvas,
      ctx,
      seed: seedCounter++,
      w: 0,
      dpr: 1,
      cols: 0,
      rows: 0,
      cleared: null,
      hasCleared: false,
      maskDirty: true,
      mask: null,
      maskCtx: null,
      imageData: null,
      texture: null,
      tctx: null,
      work: null,
      wctx: null,
      growth: reduceMotion ? 1 : START_GROWTH,
      growthStart: reduceMotion ? now - GROW_MS : now - START_GROWTH * GROW_MS,
      needsRender: true,
      lastRender: -Infinity,
      lastBrush: null,
      lastDabAt: 0,
      refillTimer: 0,
      regrowTimer: 0,
    };
  }

  function layoutCard(card) {
    const width = Math.max(1, Math.round(card.canvas.clientWidth || card.el.clientWidth || 1));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (card.cols && card.w === width && card.dpr === dpr) return;

    card.w = width;
    card.dpr = dpr;
    card.canvas.width = Math.max(1, Math.round(width * dpr));
    card.canvas.height = Math.round(LAYER_HEIGHT * dpr);

    card.cols = Math.max(1, Math.ceil(width / CELL));
    card.rows = Math.max(1, Math.ceil(LAYER_HEIGHT / CELL));
    card.cleared = new Float32Array(card.cols * card.rows);
    card.hasCleared = false;
    card.lastBrush = null;
    card.maskDirty = true;

    card.mask = document.createElement("canvas");
    card.mask.width = card.cols;
    card.mask.height = card.rows;
    card.maskCtx = card.mask.getContext("2d");
    card.imageData = card.maskCtx.createImageData(card.cols, card.rows);
    const pixels = card.imageData.data;
    for (let index = 0; index < pixels.length; index += 4) {
      pixels[index] = 255;
      pixels[index + 1] = 255;
      pixels[index + 2] = 255;
    }

    card.texture = document.createElement("canvas");
    card.texture.width = card.canvas.width;
    card.texture.height = card.canvas.height;
    card.tctx = card.texture.getContext("2d");

    card.work = document.createElement("canvas");
    card.work.width = card.canvas.width;
    card.work.height = card.canvas.height;
    card.wctx = card.work.getContext("2d");

    paintTexture(card);
    card.needsRender = true;
    card.lastRender = -Infinity;
  }

  function growthAt(card, now) {
    if (now < card.growthStart) return 0;
    return clamp((now - card.growthStart) / GROW_MS, 0, 1);
  }

  /* ---------- Mask and render ---------- */

  function updateMask(card) {
    const { cols, rows, cleared, w, imageData } = card;
    const pixels = imageData.data;
    const taper = Math.min(34, Math.max(16, w * 0.06));
    const edgeInset = 10;

    for (let col = 0; col < cols; col += 1) {
      const x = (col + 0.5) * CELL;
      const edge = Math.min(
        smoothstep(edgeInset, edgeInset + taper, x),
        smoothstep(edgeInset, edgeInset + taper, w - x)
      );
      const base = col * rows;
      const edgeAlpha = edge * 255;

      for (let row = 0; row < rows; row += 1) {
        let alpha = edgeAlpha;
        const erased = cleared[base + row];
        if (erased > 0.015) alpha *= 1 - smoothstep(0.22, 0.78, erased);
        pixels[(base + row) * 4 + 3] = Math.round(alpha);
      }
    }
  }

  function renderCard(card) {
    if (!textureReady || !card.cols) return;

    if (card.maskDirty) {
      updateMask(card);
      card.maskCtx.putImageData(card.imageData, 0, 0);
      card.maskDirty = false;
    }

    const wctx = card.wctx;
    const width = card.work.width;
    const height = card.work.height;
    const dpr = card.dpr;
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    wctx.globalCompositeOperation = "source-over";
    wctx.clearRect(0, 0, width, height);
    wctx.imageSmoothingEnabled = true;
    wctx.imageSmoothingQuality = "high";
    wctx.drawImage(card.mask, 0, 0, card.cols, card.rows, 0, 0, width, height);
    wctx.globalCompositeOperation = "source-in";
    wctx.save();
    // Snow grows from a thin ridge into a full cap by gently expanding the
    // texture around the card edge, keeping every puff whole instead of
    // slicing the top off with a moving clip.
    const ease = 1 - Math.pow(1 - card.growth, 1.75);
    const scaleY = 0.08 + 0.92 * ease;
    wctx.translate(0, CENTER_Y * dpr);
    wctx.scale(1, scaleY);
    wctx.translate(0, -CENTER_Y * dpr);
    wctx.drawImage(card.texture, 0, 0);
    wctx.restore();
    wctx.globalCompositeOperation = "source-over";

    const ctx = card.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, card.canvas.width, card.canvas.height);
    if (card.growth <= 0.001) return;

    ctx.save();
    // Wide ambient shadow, then a tighter contact shadow for depth.
    ctx.shadowColor = "rgba(12, 44, 96, 0.26)";
    ctx.shadowBlur = 16 * dpr;
    ctx.shadowOffsetY = 7 * dpr;
    ctx.drawImage(card.work, 0, 0);
    ctx.shadowColor = "rgba(12, 44, 96, 0.32)";
    ctx.shadowBlur = 4 * dpr;
    ctx.shadowOffsetY = 2 * dpr;
    ctx.drawImage(card.work, 0, 0);
    ctx.restore();
  }

  /* ---------- Brushing snow away ---------- */

  function stampBrush(card, x, y) {
    const { cols, rows, cleared } = card;
    const col0 = Math.max(0, Math.floor((x - BRUSH_OUTER) / CELL));
    const col1 = Math.min(cols - 1, Math.floor((x + BRUSH_OUTER) / CELL));
    const row0 = Math.max(0, Math.floor((y - BRUSH_OUTER) / CELL));
    const row1 = Math.min(rows - 1, Math.floor((y + BRUSH_OUTER) / CELL));
    let changed = false;

    for (let col = col0; col <= col1; col += 1) {
      const dx = (col + 0.5) * CELL - x;
      for (let row = row0; row <= row1; row += 1) {
        const dy = (row + 0.5) * CELL - y;
        const distance = Math.hypot(dx, dy);
        if (distance >= BRUSH_OUTER) continue;
        const impact = 1 - smoothstep(BRUSH_INNER, BRUSH_OUTER, distance);
        const index = col * rows + row;
        if (impact > cleared[index] + 0.001) {
          cleared[index] = impact;
          changed = true;
        }
      }
    }

    if (changed) {
      card.hasCleared = true;
      card.maskDirty = true;
      card.needsRender = true;
    }
    return changed;
  }

  function onPointerMove(card, event) {
    if (!textureReady || textureFailed) return;
    const rect = card.canvas.getBoundingClientRect();
    if (!rect.width) return;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (y > BRUSH_ZONE_Y || x < -BRUSH_OUTER || x > card.w + BRUSH_OUTER) {
      card.lastBrush = null;
      return;
    }

    let changed = false;
    const last = card.lastBrush;
    if (last) {
      const dx = x - last.x;
      const dy = y - last.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 1.25) return;
      const steps = Math.max(1, Math.min(80, Math.ceil(distance / 5)));
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps;
        if (stampBrush(card, last.x + dx * t, last.y + dy * t)) changed = true;
      }
    } else if (stampBrush(card, x, y)) {
      changed = true;
    }
    card.lastBrush = { x, y };
    if (!changed) return;

    if (reduceMotion) {
      scheduleReducedRefill(card);
    } else {
      const now = performance.now();
      if (now - card.lastDabAt > 36) {
        card.lastDabAt = now;
        spawnBrushDust(
          rect.left + x,
          rect.top + clamp(y, 5, 32),
          1 + (Math.random() < 0.45 ? 1 : 0)
        );
      }
    }
    requestTick();
  }

  function scheduleReducedRefill(card) {
    window.clearTimeout(card.refillTimer);
    card.refillTimer = window.setTimeout(() => {
      if (!card.cleared) return;
      card.cleared.fill(0);
      card.hasCleared = false;
      card.maskDirty = true;
      card.needsRender = true;
      requestTick();
    }, 3200);
  }

  function decayCard(card, dt) {
    if (!card.hasCleared || reduceMotion) return false;
    const decay = Math.exp(-dt / REFILL_TAU);
    const { cleared } = card;
    let max = 0;
    for (let index = 0; index < cleared.length; index += 1) {
      const value = cleared[index];
      if (value > 0.004) {
        const next = value * decay;
        cleared[index] = next;
        if (next > max) max = next;
      } else if (value !== 0) {
        cleared[index] = 0;
      }
    }
    if (max < 0.055) {
      cleared.fill(0);
      card.hasCleared = false;
      card.maskDirty = true;
      card.needsRender = true;
      return false;
    }
    card.maskDirty = true;
    card.needsRender = true;
    return true;
  }

  /* ---------- Falling snow overlay ---------- */

  function setupOverlay() {
    if (reduceMotion || overlayCanvas) return;
    overlayCanvas = document.createElement("canvas");
    overlayCanvas.className = "snow-fx-layer";
    overlayCanvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(overlayCanvas);
    overlayCtx = overlayCanvas.getContext("2d");
    sizeOverlay();
  }

  function sizeOverlay() {
    if (!overlayCanvas || !overlayCtx) return;
    overlayW = document.documentElement.clientWidth || window.innerWidth;
    overlayH = window.innerHeight;
    overlayDpr = Math.min(window.devicePixelRatio || 1, 2);
    overlayCanvas.width = Math.max(1, Math.round(overlayW * overlayDpr));
    overlayCanvas.height = Math.max(1, Math.round(overlayH * overlayDpr));
    overlayCtx.setTransform(overlayDpr, 0, 0, overlayDpr, 0, 0);
  }

  function pushParticle(particle) {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    particles.push(particle);
  }

  function spawnBrushDust(x, y, count) {
    for (let index = 0; index < count; index += 1) {
      const spark = Math.random() < 0.18;
      pushParticle({
        kind: spark ? "spark" : "crumb",
        x: x + rand(-11, 11),
        y: y + rand(-5, 5),
        vx: rand(-30, 30),
        vy: rand(-26, 18) - (spark ? 8 : 0),
        gravity: spark ? 170 : rand(360, 520),
        drag: 0.9,
        size: spark ? rand(1.5, 2.5) : rand(1.2, 3.0),
        flatten: rand(0.66, 0.94),
        color: pick(SNOW_COLORS),
        alpha: rand(0.72, 1),
        age: 0,
        maxAge: spark ? rand(0.42, 0.7) : rand(0.48, 0.92),
        rot: rand(0, TAU),
        vr: rand(-4.5, 4.5),
        seed: rand(0, TAU),
      });
    }
  }

  function spawnClearBurst(rect, amount) {
    const strength = 0.35 + amount * 0.65;
    const count = Math.round(clamp(rect.width / 11, 22, 78) * strength);
    for (let index = 0; index < count; index += 1) {
      const spark = index % 6 === 0;
      pushParticle({
        kind: spark ? "spark" : "crumb",
        x: rect.left + rand(22, Math.max(23, rect.width - 22)),
        y: rect.top + rand(5, 32),
        vx: rand(-48, 48),
        vy: rand(-72, 18),
        gravity: spark ? 240 : rand(560, 780),
        drag: 0.28,
        size: spark ? rand(2.2, 3.8) : rand(1.3, 4.1),
        flatten: rand(0.62, 0.94),
        color: pick(SNOW_COLORS),
        alpha: rand(0.72, 1),
        age: 0,
        maxAge: spark ? rand(0.55, 0.95) : rand(0.72, 1.32),
        rot: rand(0, TAU),
        vr: rand(-5, 5),
        seed: rand(0, TAU),
      });
    }
  }

  function spawnFallingSheet(card, rect) {
    const count = Math.min(6, Math.max(2, Math.round(card.w / 165)));
    const stripCss = card.w / count;
    const dpr = card.dpr;
    // Use the unshadowed work buffer so falling pieces stay crisp.
    const source = card.work;

    for (let index = 0; index < count; index += 1) {
      const start = Math.round(index * stripCss * dpr);
      const end = Math.round((index + 1) * stripCss * dpr);
      const stripWidth = Math.max(1, end - start);
      const strip = document.createElement("canvas");
      strip.width = stripWidth;
      strip.height = source.height;
      const stripCtx = strip.getContext("2d");
      if (!stripCtx) continue;
      stripCtx.drawImage(source, start, 0, stripWidth, source.height, 0, 0, stripWidth, source.height);

      const centerOffset = index - (count - 1) / 2;
      sheets.push({
        img: strip,
        x: rect.left + start / dpr,
        y: rect.top,
        w: stripWidth / dpr,
        h: LAYER_HEIGHT,
        vx: centerOffset * 14 + rand(-18, 18),
        vy: rand(-34, 6),
        gravity: rand(760, 980),
        vr: centerOffset * 0.045 + rand(-0.09, 0.09),
        age: 0,
        delay: rand(0, 0.045) + Math.abs(centerOffset) * 0.008,
        maxAge: rand(0.8, 1.04),
      });
    }
  }

  function drawSpark(ctx, x, y, size, rotation) {
    const long = size * 1.7;
    const waist = size * 0.2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(0, -long);
    ctx.quadraticCurveTo(waist, -waist, long, 0);
    ctx.quadraticCurveTo(waist, waist, 0, long);
    ctx.quadraticCurveTo(-waist, waist, -long, 0);
    ctx.quadraticCurveTo(-waist, -waist, 0, -long);
    ctx.fill();
    ctx.restore();
  }

  function updateOverlay(dt) {
    if (!overlayCtx || (!sheets.length && !particles.length)) return false;

    for (let index = sheets.length - 1; index >= 0; index -= 1) {
      const sheet = sheets[index];
      sheet.age += dt;
      if (sheet.age - sheet.delay > sheet.maxAge) sheets.splice(index, 1);
    }

    for (let index = particles.length - 1; index >= 0; index -= 1) {
      const particle = particles[index];
      particle.age += dt;
      if (particle.age >= particle.maxAge) {
        particles.splice(index, 1);
        continue;
      }
      const drag = Math.exp(-particle.drag * dt);
      particle.vx *= drag;
      particle.vy = particle.vy * drag + particle.gravity * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.rot += particle.vr * dt;
    }

    const ctx = overlayCtx;
    ctx.setTransform(overlayDpr, 0, 0, overlayDpr, 0, 0);
    ctx.clearRect(0, 0, overlayW, overlayH);

    for (const sheet of sheets) {
      const age = sheet.age - sheet.delay;
      if (age < 0) continue;
      const x = sheet.x + sheet.vx * age;
      const y = sheet.y + sheet.vy * age + 0.5 * sheet.gravity * age * age;
      const alpha = 1 - smoothstep(sheet.maxAge * 0.6, sheet.maxAge, age);
      if (alpha <= 0.01) continue;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x + sheet.w / 2, y + sheet.h / 2);
      ctx.rotate(sheet.vr * age);
      ctx.drawImage(sheet.img, -sheet.w / 2, -sheet.h / 2, sheet.w, sheet.h);
      ctx.restore();
    }

    ctx.save();
    ctx.shadowColor = "rgba(35, 77, 132, 0.28)";
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1.5;
    for (const particle of particles) {
      const fadeIn = smoothstep(0, 0.06, particle.age);
      const fadeOut = 1 - smoothstep(particle.maxAge * 0.62, particle.maxAge, particle.age);
      const alpha = particle.alpha * fadeIn * fadeOut;
      if (alpha <= 0.01) continue;
      ctx.globalAlpha = alpha;
      if (particle.kind === "spark") {
        const shimmer = 0.72 + 0.28 * Math.sin(particle.age * 20 + particle.seed);
        drawSpark(ctx, particle.x, particle.y, particle.size * shimmer, particle.rot);
      } else {
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.ellipse(
          particle.x,
          particle.y,
          particle.size,
          particle.size * particle.flatten,
          particle.rot,
          0,
          TAU
        );
        ctx.fill();
      }
    }
    ctx.restore();

    return sheets.length > 0 || particles.length > 0;
  }

  /* ---------- Click-to-clear ---------- */

  function clearCardSnow(card) {
    if (!textureReady || textureFailed) return;
    const now = performance.now();
    const rect = card.canvas.getBoundingClientRect();
    const amount = card.growth;

    if (amount > 0.02) {
      if (card.needsRender) renderCard(card);
      if (!reduceMotion) {
        spawnFallingSheet(card, rect);
        spawnClearBurst(rect, amount);
      }
    }

    card.cleared.fill(0);
    card.hasCleared = false;
    card.maskDirty = true;
    card.lastBrush = null;
    card.growth = 0;
    card.growthStart = now + PAUSE_MS;
    card.needsRender = false;
    card.lastRender = -Infinity;
    window.clearTimeout(card.refillTimer);

    const ctx = card.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, card.canvas.width, card.canvas.height);

    window.clearTimeout(card.regrowTimer);
    if (reduceMotion) {
      card.regrowTimer = window.setTimeout(() => {
        if (!textureReady || textureFailed) return;
        card.growth = 1;
        card.growthStart = performance.now() - GROW_MS;
        card.needsRender = true;
        card.lastRender = -Infinity;
        requestTick();
      }, PAUSE_MS + 1800);
    } else {
      requestTick();
    }
  }

  function onCardClick(card, event) {
    if (!textureReady || textureFailed) return;
    if (!(event.target instanceof Element) || event.target.closest(IGNORE_CLICK)) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    clearCardSnow(card);
  }

  /* ---------- Frame loop ---------- */

  function requestTick() {
    if (rafId || document.hidden) return;
    lastTick = performance.now();
    rafId = window.requestAnimationFrame(tick);
  }

  function tick(now) {
    rafId = 0;
    if (!textureReady || document.hidden) return;
    const dt = clamp((now - lastTick) / 1000, 0.001, 0.05);
    lastTick = now;
    let keepGoing = false;

    for (const card of cards) {
      if (!card.cols) continue;
      const current = growthAt(card, now);
      if (Math.abs(current - card.growth) > 0.00002) {
        card.growth = current;
        card.needsRender = true;
      }
      if (decayCard(card, dt)) keepGoing = true;
      if (card.needsRender) {
        if (now - card.lastRender >= FRAME_INTERVAL - 2) {
          renderCard(card);
          card.lastRender = now;
          card.needsRender = false;
        } else {
          keepGoing = true;
        }
      }
      if (!reduceMotion && card.growth < 1) keepGoing = true;
    }

    if (updateOverlay(dt)) keepGoing = true;
    if (keepGoing) requestTick();
  }

  /* ---------- Events, sizing, startup ---------- */

  function bindCard(card) {
    card.el.addEventListener("pointermove", (event) => onPointerMove(card, event), { passive: true });
    card.el.addEventListener("pointerleave", () => {
      card.lastBrush = null;
    });
    card.el.addEventListener("click", (event) => onCardClick(card, event));
  }

  function onResize() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      sizeOverlay();
      scheduleLayout();
    }, 120);
  }

  function onVisibilityChange() {
    if (document.hidden) {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      return;
    }
    if (!textureReady) return;
    const now = performance.now();
    for (const card of cards) {
      card.lastRender = -Infinity;
      card.needsRender = true;
      if (reduceMotion && card.growth < 1 && now >= card.growthStart) card.growth = 1;
    }
    requestTick();
  }

  function scheduleLayout() {
    if (layoutFrame) return;
    layoutFrame = window.requestAnimationFrame(() => {
      layoutFrame = 0;
      if (!textureReady || textureFailed) return;
      let changed = false;
      for (const card of cards) {
        const width = Math.max(1, Math.round(card.canvas.clientWidth || card.el.clientWidth || 1));
        if (card.w !== width || !card.cols) {
          layoutCard(card);
          changed = true;
        }
      }
      if (changed) {
        for (const card of cards) renderCard(card);
        const stamp = performance.now();
        for (const card of cards) {
          card.lastRender = stamp;
          card.needsRender = false;
        }
        requestTick();
      }
    });
  }

  function start() {
    cards = [];
    setupOverlay();
    for (const el of elements) {
      const card = createCard(el);
      if (!card) continue;
      cards.push(card);
      bindCard(card);
    }
    if (!cards.length) return;

    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(scheduleLayout);
      for (const card of cards) observer.observe(card.el);
    }
    window.addEventListener("resize", onResize, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);

    snowImage = new Image();
    snowImage.decoding = "async";
    snowImage.onload = () => {
      textureReady = true;
      for (const card of cards) {
        layoutCard(card);
        const now = performance.now();
        if (!reduceMotion) {
          card.growth = growthAt(card, now);
        }
        renderCard(card);
        card.lastRender = now;
        card.needsRender = false;
      }
      // Swap the static fallback for live canvases only after they are painted.
      body.classList.add("snow-ready");
      requestTick();
    };
    snowImage.onerror = () => {
      textureFailed = true;
    };
    snowImage.src = textureUrl;
  }

  start();
})();
