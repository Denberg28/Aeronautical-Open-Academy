"use strict";
// Instructor-guided fullscreen slide presentation mode for quizzes, activities, and examinations.
// Displays one question per fullscreen slide with lettered options only (no selection or key),
// native fullscreen support, slide annotation tools (Pointer, Laser, Pen, Eraser, Undo, Clear),
// smooth Zoom In / Zoom Out (60%–200%), and an end-of-item confirmation before revealing the answer key.
window.academyPresenter = (() => {
  const LETTERS = ["A", "B", "C", "D", "E", "F"];
  const ZOOM_LEVELS = [60, 75, 90, 100, 115, 130, 150, 175, 200];
  const INK_COLORS = [
    { id: "red", label: "Red ink", hex: "#e11d48" },
    { id: "blue", label: "Blue ink", hex: "#2563eb" },
    { id: "navy", label: "Navy ink", hex: "#0b1f44" },
    { id: "gold", label: "Gold ink", hex: "#d97706" },
  ];
  const MAX_STROKES_PER_SLIDE = 300;
  const MAX_POINTS_PER_STROKE = 1500;
  const LASER_TTL_MS = 380;

  const escapeHtml = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
          c
        ],
    );

  const paragraphs = (text) =>
    String(text ?? "")
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .filter(Boolean)
      .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
      .join("");

  let current = null;
  let wired = false;
  let resizeObserver = null;
  let laserRaf = 0;

  const dialogEl = () => document.getElementById("presenter-dialog");

  function slideKey(state) {
    if (!state) return "";
    if (state.view === "written") return "written";
    if (state.view === "key") return "key";
    return `slide-${state.index}`;
  }

  function currentStrokes() {
    if (!current) return [];
    const key = slideKey(current);
    if (!current.strokesBySlide.has(key)) current.strokesBySlide.set(key, []);
    return current.strokesBySlide.get(key);
  }

  function pushUndoSnapshot() {
    if (!current) return;
    const key = slideKey(current);
    if (!current.undoBySlide.has(key)) current.undoBySlide.set(key, []);
    const stack = current.undoBySlide.get(key);
    const copy = currentStrokes().map((s) => ({
      color: s.color,
      points: s.points.map((p) => [p[0], p[1]]),
    }));
    stack.push(copy);
    if (stack.length > 30) stack.shift();
  }

  function normalizeItem(item, subjectTitle) {
    const kind =
      item.assessment_type === "examination"
        ? "Examination"
        : item.kind === "quiz"
          ? "Quiz"
          : "Activity";
    let questions = [];
    if (Array.isArray(item.questions) && item.questions.length) {
      questions = item.questions.map((q) => ({
        prompt: String(q.prompt ?? ""),
        options: Array.isArray(q.options) ? q.options.map((o) => String(o ?? "")) : [],
        ...(Number.isInteger(q.correct_index) ? { correct_index: q.correct_index } : {}),
      }));
    } else if (item.kind === "quiz" && Array.isArray(item.options) && item.options.length) {
      questions = [
        {
          prompt: String(item.body ?? ""),
          options: item.options.map((o) => String(o ?? "")),
          ...(Number.isInteger(item.correct_index) ? { correct_index: item.correct_index } : {}),
        },
      ];
    }
    const hasAnswerKey =
      questions.length > 0 &&
      questions.every(
        (q) =>
          Number.isInteger(q.correct_index) &&
          q.correct_index >= 0 &&
          q.correct_index < q.options.length,
      );
    return {
      id: item.id,
      subjectId: item.subject_id || "",
      kind,
      title: String(item.title ?? ""),
      body: String(item.body ?? ""),
      bodyHtml: typeof item.body_html === "string" && item.body_html.trim() ? item.body_html : null,
      paragraphSpacing: ["compact", "normal", "relaxed", "loose"].includes(item.paragraph_spacing)
        ? item.paragraph_spacing
        : "normal",
      subjectTitle: String(subjectTitle ?? ""),
      questions,
      hasAnswerKey,
      index: 0,
      view: questions.length ? "slide" : "written",
      confirmOpen: false,
      readImage: null,
      setFullscreen: null,
      priorFullscreen: false,
      isFullscreen: false,
      tool: "cursor", // cursor | laser | pen | eraser
      inkColor: INK_COLORS[0].hex,
      zoomIndex: ZOOM_LEVELS.indexOf(100),
      strokesBySlide: new Map(),
      undoBySlide: new Map(),
      activeStroke: null,
      erasing: false,
      eraserDirty: false,
      laserTrail: [],
      laserPos: null,
    };
  }

  function colorHex(idOrHex) {
    return INK_COLORS.find((c) => c.id === idOrHex || c.hex === idOrHex)?.hex || INK_COLORS[0].hex;
  }

  function syncCanvasSizes() {
    const dialog = dialogEl();
    if (!dialog || !current) return;
    const frame = dialog.querySelector(".presenter-slide-frame");
    const ink = dialog.querySelector(".presenter-ink-canvas");
    const laser = dialog.querySelector(".presenter-laser-canvas");
    if (!frame || !ink || !laser) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(frame.clientWidth * dpr));
    const h = Math.max(1, Math.round(frame.clientHeight * dpr));
    if (ink.width !== w || ink.height !== h) {
      ink.width = w;
      ink.height = h;
    }
    if (laser.width !== w || laser.height !== h) {
      laser.width = w;
      laser.height = h;
    }
    redrawInk();
  }

  function redrawInk() {
    const dialog = dialogEl();
    if (!dialog || !current) return;
    const canvas = dialog.querySelector(".presenter-ink-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const strokes = currentStrokes();
    if (!strokes.length) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const stroke of strokes) {
      if (!stroke.points.length) continue;
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = Math.max(2.5, 3.2 * dpr);
      if (stroke.points.length === 1) {
        ctx.beginPath();
        ctx.arc(
          stroke.points[0][0] * canvas.width,
          stroke.points[0][1] * canvas.height,
          ctx.lineWidth * 0.65,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(stroke.points[0][0] * canvas.width, stroke.points[0][1] * canvas.height);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i][0] * canvas.width, stroke.points[i][1] * canvas.height);
      }
      ctx.stroke();
    }
  }

  function stopLaserLoop() {
    if (laserRaf) {
      cancelAnimationFrame(laserRaf);
      laserRaf = 0;
    }
  }

  function drawLaserFrame() {
    laserRaf = 0;
    const dialog = dialogEl();
    if (!dialog || !current) return;
    const canvas = dialog.querySelector(".presenter-laser-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const now = performance.now();
    current.laserTrail = current.laserTrail.filter((pt) => now - pt.t < LASER_TTL_MS);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (current.laserTrail.length > 1) {
      for (let i = 1; i < current.laserTrail.length; i++) {
        const a = current.laserTrail[i - 1];
        const b = current.laserTrail[i];
        const age = Math.max(0, 1 - (now - b.t) / LASER_TTL_MS);
        ctx.strokeStyle = `rgba(239, 68, 68, ${(age * 0.65).toFixed(3)})`;
        ctx.lineWidth = Math.max(2, (3 + age * 4) * dpr);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(a.x * canvas.width, a.y * canvas.height);
        ctx.lineTo(b.x * canvas.width, b.y * canvas.height);
        ctx.stroke();
      }
    }
    if (current.tool === "laser" && current.laserPos) {
      const px = current.laserPos.x * canvas.width;
      const py = current.laserPos.y * canvas.height;
      const glow = ctx.createRadialGradient(px, py, 1 * dpr, px, py, 14 * dpr);
      glow.addColorStop(0, "rgba(255, 255, 255, 0.98)");
      glow.addColorStop(0.28, "rgba(239, 68, 68, 0.95)");
      glow.addColorStop(0.65, "rgba(239, 68, 68, 0.32)");
      glow.addColorStop(1, "rgba(239, 68, 68, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(px, py, 14 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }
    if (current.laserTrail.length > 0) {
      laserRaf = requestAnimationFrame(drawLaserFrame);
    }
  }

  function scheduleLaser() {
    if (!laserRaf) laserRaf = requestAnimationFrame(drawLaserFrame);
  }

  function pointerToNormalized(canvas, event) {
    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height)));
    return [nx, ny];
  }

  function eraseAt(nx, ny) {
    if (!current) return false;
    const strokes = currentStrokes();
    if (!strokes.length) return false;
    const radiusSq = 0.024 * 0.024;
    const kept = [];
    let removed = false;
    for (const stroke of strokes) {
      let hit = false;
      for (const pt of stroke.points) {
        const dx = pt[0] - nx;
        const dy = pt[1] - ny;
        if (dx * dx + dy * dy <= radiusSq) {
          hit = true;
          break;
        }
      }
      if (hit) removed = true;
      else kept.push(stroke);
    }
    if (removed) {
      if (!current.eraserDirty) {
        pushUndoSnapshot();
        current.eraserDirty = true;
      }
      current.strokesBySlide.set(slideKey(current), kept);
      redrawInk();
      syncToolbarState();
    }
    return removed;
  }

  function syncToolbarState() {
    const dialog = dialogEl();
    if (!dialog || !current) return;
    const frame = dialog.querySelector(".presenter-slide-frame");
    const zoom = ZOOM_LEVELS[current.zoomIndex] || 100;
    if (frame) {
      frame.dataset.tool = current.tool;
      frame.dataset.zoom = String(zoom);
    }
    for (const btn of dialog.querySelectorAll("[data-presenter-tool]")) {
      const active = btn.dataset.presenterTool === current.tool;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
    for (const btn of dialog.querySelectorAll("[data-presenter-color]")) {
      const active = colorHex(btn.dataset.presenterColor) === current.inkColor;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
    const colorsEl = dialog.querySelector(".presenter-colors");
    if (colorsEl) colorsEl.hidden = current.tool !== "pen";
    const zoomBtn = dialog.querySelector('[data-presenter="zoom-reset"]');
    if (zoomBtn) zoomBtn.textContent = `${zoom}%`;
    const zoomOutBtn = dialog.querySelector('[data-presenter="zoom-out"]');
    const zoomInBtn = dialog.querySelector('[data-presenter="zoom-in"]');
    if (zoomOutBtn) zoomOutBtn.disabled = current.zoomIndex <= 0;
    if (zoomInBtn) zoomInBtn.disabled = current.zoomIndex >= ZOOM_LEVELS.length - 1;
    const hasInk = currentStrokes().length > 0;
    const hasUndo = (current.undoBySlide.get(slideKey(current))?.length || 0) > 0;
    const undoBtn = dialog.querySelector('[data-presenter="undo-ink"]');
    const clearBtn = dialog.querySelector('[data-presenter="clear-ink"]');
    if (undoBtn) undoBtn.disabled = !hasUndo;
    if (clearBtn) clearBtn.disabled = !hasInk;
    const fsBtn = dialog.querySelector('[data-presenter="fullscreen"]');
    if (fsBtn) {
      const activeFs = current.isFullscreen || document.fullscreenElement === dialog;
      fsBtn.textContent = activeFs ? "Exit full screen" : "Full screen";
      fsBtn.setAttribute("aria-pressed", String(activeFs));
    }
  }

  function setTool(nextTool) {
    if (!current || !["cursor", "laser", "pen", "eraser"].includes(nextTool)) return;
    current.tool = nextTool;
    current.activeStroke = null;
    current.erasing = false;
    current.eraserDirty = false;
    if (nextTool !== "laser") {
      current.laserPos = null;
      current.laserTrail = [];
      stopLaserLoop();
      const canvas = dialogEl()?.querySelector(".presenter-laser-canvas");
      canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    }
    syncToolbarState();
  }

  function adjustZoom(delta) {
    if (!current) return;
    const next = Math.max(0, Math.min(ZOOM_LEVELS.length - 1, current.zoomIndex + delta));
    if (next === current.zoomIndex) return;
    current.zoomIndex = next;
    syncToolbarState();
    requestAnimationFrame(syncCanvasSizes);
  }

  function resetZoom() {
    if (!current) return;
    current.zoomIndex = ZOOM_LEVELS.indexOf(100);
    syncToolbarState();
    requestAnimationFrame(syncCanvasSizes);
  }

  function undoInk() {
    if (!current) return;
    const stack = current.undoBySlide.get(slideKey(current));
    if (!stack || !stack.length) return;
    current.strokesBySlide.set(slideKey(current), stack.pop());
    redrawInk();
    syncToolbarState();
  }

  function clearInk() {
    if (!current || !currentStrokes().length) return;
    pushUndoSnapshot();
    current.strokesBySlide.set(slideKey(current), []);
    redrawInk();
    syncToolbarState();
  }

  function bindSlideCanvasEvents() {
    const dialog = dialogEl();
    if (!dialog || !current) return;
    const frame = dialog.querySelector(".presenter-slide-frame");
    const laserCanvas = dialog.querySelector(".presenter-laser-canvas");
    if (!frame || !laserCanvas) return;

    if (resizeObserver) resizeObserver.disconnect();
    resizeObserver = new ResizeObserver(() => syncCanvasSizes());
    resizeObserver.observe(frame);
    syncCanvasSizes();

    laserCanvas.addEventListener("pointerdown", (event) => {
      if (!current || current.confirmOpen || current.tool === "cursor") return;
      event.preventDefault();
      laserCanvas.setPointerCapture?.(event.pointerId);
      const [nx, ny] = pointerToNormalized(laserCanvas, event);
      if (current.tool === "pen") {
        const strokes = currentStrokes();
        pushUndoSnapshot();
        if (strokes.length >= MAX_STROKES_PER_SLIDE) strokes.shift();
        const stroke = { color: current.inkColor, points: [[nx, ny]] };
        strokes.push(stroke);
        current.activeStroke = stroke;
        redrawInk();
        syncToolbarState();
      } else if (current.tool === "eraser") {
        current.erasing = true;
        current.eraserDirty = false;
        eraseAt(nx, ny);
      } else if (current.tool === "laser") {
        current.laserPos = { x: nx, y: ny };
        current.laserTrail.push({ x: nx, y: ny, t: performance.now() });
        scheduleLaser();
      }
    });

    laserCanvas.addEventListener("pointermove", (event) => {
      if (!current || current.confirmOpen || current.tool === "cursor") return;
      const [nx, ny] = pointerToNormalized(laserCanvas, event);
      if (current.tool === "laser") {
        current.laserPos = { x: nx, y: ny };
        current.laserTrail.push({ x: nx, y: ny, t: performance.now() });
        if (current.laserTrail.length > 60) current.laserTrail.shift();
        scheduleLaser();
      } else if (current.tool === "pen" && current.activeStroke) {
        const pts = current.activeStroke.points;
        const last = pts[pts.length - 1];
        const dx = nx - last[0];
        const dy = ny - last[1];
        if (dx * dx + dy * dy >= 0.000004 && pts.length < MAX_POINTS_PER_STROKE) {
          pts.push([nx, ny]);
          redrawInk();
        }
      } else if (current.tool === "eraser" && current.erasing) {
        eraseAt(nx, ny);
      }
    });

    const endPointer = () => {
      if (!current) return;
      current.activeStroke = null;
      current.erasing = false;
      current.eraserDirty = false;
    };
    laserCanvas.addEventListener("pointerup", endPointer);
    laserCanvas.addEventListener("pointercancel", endPointer);
    laserCanvas.addEventListener("pointerleave", () => {
      if (!current) return;
      if (current.tool === "laser") {
        current.laserPos = null;
        scheduleLaser();
      }
    });
  }

  function render() {
    const dialog = dialogEl();
    if (!dialog || !current) return;
    stopLaserLoop();
    current.laserPos = null;
    current.laserTrail = [];
    const total = current.questions.length;
    const isLast = total > 0 && current.index === total - 1;
    const zoom = ZOOM_LEVELS[current.zoomIndex] || 100;
    const statusText =
      current.view === "written"
        ? "Instructor-guided slide"
        : current.view === "key"
          ? `Answer key · ${total} ${total === 1 ? "question" : "questions"}`
          : `Question ${current.index + 1} of ${total}`;

    let cardMarkup = "";
    let navMarkup = "";

    if (current.view === "written") {
      const richMarkup =
        current.bodyHtml && window.academyEditor?.renderSafeHtml
          ? window.academyEditor.renderSafeHtml(current.bodyHtml, current.id)
          : "";
      const bodyMarkup = richMarkup || paragraphs(current.body);
      cardMarkup = `<div class="presenter-card presenter-written"><div class="presenter-eyebrow">${escapeHtml(current.kind.toUpperCase())} · INSTRUCTOR-GUIDED</div><h2>${escapeHtml(current.title)}</h2><div class="presenter-body${richMarkup ? " rich-copy" : ""}" data-spacing="${escapeHtml(current.paragraphSpacing)}">${bodyMarkup}</div></div>`;
      navMarkup = `<span class="presenter-counter">Written prompt</span><button type="button" class="primary" data-presenter="close">Exit</button>`;
    } else if (current.view === "slide") {
      const q = current.questions[current.index];
      const num = String(current.index + 1).padStart(2, "0");
      const tot = String(total).padStart(2, "0");
      // Strictly render lettered options only — never expose selection controls or correct answers during play.
      cardMarkup = `<div class="presenter-card" data-presenter-slide="${current.index + 1}"><div class="presenter-eyebrow">QUESTION ${num} OF ${tot}</div><h2 class="presenter-prompt">${escapeHtml(q.prompt)}</h2><ol class="presenter-options">${q.options
        .map(
          (option, idx) =>
            `<li class="presenter-option"><span class="presenter-letter">${escapeHtml(LETTERS[idx] || String(idx + 1))}</span><span class="presenter-option-text">${escapeHtml(option)}</span></li>`,
        )
        .join("")}</ol></div>`;
      navMarkup = `<button type="button" class="presenter-arrow" data-presenter="prev" ${current.index === 0 ? "disabled" : ""} aria-label="Previous question"><span aria-hidden="true">←</span> Previous</button><span class="presenter-counter">${current.index + 1} / ${total}</span><button type="button" class="primary presenter-arrow" data-presenter="next" aria-label="${isLast ? "Finish and check answers" : "Next question"}">${isLast ? "Finish" : "Next"} <span aria-hidden="true">→</span></button>`;
    } else {
      cardMarkup = `<div class="presenter-card presenter-key-card" data-presenter-key="true"><div class="presenter-eyebrow">ANSWER KEY · CLASS CHECK</div><h2>${escapeHtml(current.title)}</h2><ol class="presenter-key-list">${current.questions
        .map((q, i) => {
          const letter = LETTERS[q.correct_index] || String(q.correct_index + 1);
          const answerText = q.options[q.correct_index] ?? "";
          return `<li class="presenter-key-row"><span class="presenter-key-num">${String(i + 1).padStart(2, "0")}</span><div class="presenter-key-detail"><div class="presenter-key-prompt">${escapeHtml(q.prompt)}</div><div class="presenter-key-answer"><span class="presenter-letter answer">${escapeHtml(letter)}</span><span>${escapeHtml(answerText)}</span></div></div></li>`;
        })
        .join("")}</ol></div>`;
      navMarkup = `<button type="button" class="presenter-arrow" data-presenter="review-slides"><span aria-hidden="true">←</span> Back to questions</button><span class="presenter-counter">Answer key</span><button type="button" class="primary" data-presenter="close">Exit</button>`;
    }

    const toolsMarkup = `<div class="presenter-toolbar" role="toolbar" aria-label="Presentation slide tools"><div class="presenter-tool-group" role="group" aria-label="Pointer and drawing tools"><button type="button" class="presenter-tool-btn${current.tool === "cursor" ? " active" : ""}" data-presenter="tool" data-presenter-tool="cursor" aria-pressed="${current.tool === "cursor"}" title="Pointer (V)">Pointer</button><button type="button" class="presenter-tool-btn${current.tool === "laser" ? " active" : ""}" data-presenter="tool" data-presenter-tool="laser" aria-pressed="${current.tool === "laser"}" title="Laser pointer (L)"><span class="tool-dot laser-dot" aria-hidden="true"></span>Laser</button><button type="button" class="presenter-tool-btn${current.tool === "pen" ? " active" : ""}" data-presenter="tool" data-presenter-tool="pen" aria-pressed="${current.tool === "pen"}" title="Pen marker (P)">Pen</button><button type="button" class="presenter-tool-btn${current.tool === "eraser" ? " active" : ""}" data-presenter="tool" data-presenter-tool="eraser" aria-pressed="${current.tool === "eraser"}" title="Eraser (E)">Eraser</button></div><div class="presenter-colors" role="group" aria-label="Pen ink color"${current.tool === "pen" ? "" : " hidden"}>${INK_COLORS.map((c) => `<button type="button" class="presenter-swatch swatch-${c.id}${current.inkColor === c.hex ? " active" : ""}" data-presenter="color" data-presenter-color="${c.id}" aria-label="${c.label}" aria-pressed="${current.inkColor === c.hex}" title="${c.label}"></button>`).join("")}</div><div class="presenter-tool-group" role="group" aria-label="Ink actions"><button type="button" class="presenter-tool-btn" data-presenter="undo-ink" title="Undo stroke (Ctrl+Z)" aria-label="Undo annotation">Undo</button><button type="button" class="presenter-tool-btn" data-presenter="clear-ink" title="Clear slide annotations (C)" aria-label="Clear slide annotations">Clear</button></div><div class="presenter-tool-group presenter-zoom-group" role="group" aria-label="Slide zoom"><button type="button" class="presenter-tool-btn" data-presenter="zoom-out" title="Zoom out (-)" aria-label="Zoom out">−</button><button type="button" class="presenter-tool-btn presenter-zoom-readout" data-presenter="zoom-reset" title="Reset zoom to 100% (0)" aria-label="Reset zoom">${zoom}%</button><button type="button" class="presenter-tool-btn" data-presenter="zoom-in" title="Zoom in (+)" aria-label="Zoom in">+</button></div></div>`;

    const confirmMarkup = current.confirmOpen
      ? `<div id="presenter-confirm" class="presenter-confirm" role="alertdialog" aria-modal="true" aria-labelledby="presenter-confirm-title"><div class="presenter-confirm-box"><h3 id="presenter-confirm-title">${
          current.hasAnswerKey ? "Show answer key?" : "End of assessment"
        }</h3><p>${
          current.hasAnswerKey
            ? "You have reached the end of this item. Reveal the answer key now so the class can check their answers?"
            : "You have reached the last question. Answer keys are restricted to the authoring editor or administrator."
        }</p><div class="presenter-confirm-actions"><button type="button" data-presenter="confirm-no">${
          current.hasAnswerKey ? "Cancel" : "Stay on question"
        }</button>${
          current.hasAnswerKey
            ? '<button type="button" class="primary" data-presenter="confirm-yes">Show answer key</button>'
            : '<button type="button" class="primary" data-presenter="close">Exit presentation</button>'
        }</div></div></div>`
      : "";

    const activeFs = current.isFullscreen || document.fullscreenElement === dialog;
    dialog.innerHTML = `<div class="presenter-shell"><header class="presenter-header"><div class="presenter-meta"><span class="tag blue">${escapeHtml(current.kind)}</span><div class="presenter-meta-copy"><div class="presenter-title">${escapeHtml(current.title)}</div>${current.subjectTitle ? `<div class="presenter-subject">${escapeHtml(current.subjectTitle)}</div>` : ""}</div></div><div class="presenter-status" role="status" aria-live="polite">${escapeHtml(statusText)}</div><div class="presenter-controls"><button type="button" class="quiet" data-presenter="fullscreen" aria-label="Toggle full screen" aria-pressed="${activeFs}" title="Toggle full screen (F)">${activeFs ? "Exit full screen" : "Full screen"}</button><button type="button" class="quiet" data-presenter="close" aria-label="Exit presentation" title="Exit presentation (Esc)">Exit</button></div></header><main class="presenter-stage"><div class="presenter-slide-frame" data-zoom="${zoom}" data-tool="${escapeHtml(current.tool)}">${cardMarkup}<canvas class="presenter-ink-canvas" aria-hidden="true"></canvas><canvas class="presenter-laser-canvas" aria-hidden="true"></canvas></div></main><footer class="presenter-footer"><div class="presenter-nav-group">${navMarkup}</div>${toolsMarkup}</footer>${confirmMarkup}</div>`;

    bindSlideCanvasEvents();
    syncToolbarState();

    if (current.view === "written" && current.readImage && window.academyEditor?.hydrateImages) {
      void window.academyEditor.hydrateImages(dialog, current.readImage, {
        subjectId: current.subjectId,
      });
    }

    if (current.confirmOpen) {
      dialog.querySelector('[data-presenter="confirm-no"], [data-presenter="confirm-yes"]')?.focus();
    }
  }

  function advance() {
    if (!current || current.view !== "slide" || current.confirmOpen) return;
    if (current.index < current.questions.length - 1) {
      current.index++;
      render();
    } else {
      current.confirmOpen = true;
      render();
    }
  }

  function back() {
    if (!current || current.view !== "slide" || current.confirmOpen) return;
    if (current.index > 0) {
      current.index--;
      render();
    }
  }

  async function applyFullscreen(dialog, enabled) {
    if (!current) return;
    if (typeof current.setFullscreen === "function") {
      try {
        const res = await current.setFullscreen(Boolean(enabled));
        if (current) {
          current.isFullscreen = Boolean(res?.fullscreen ?? enabled);
          syncToolbarState();
          requestAnimationFrame(syncCanvasSizes);
        }
        return;
      } catch {
        /* Fallback to DOM fullscreen if native IPC unavailable. */
      }
    }
    if (enabled) {
      if (document.fullscreenElement !== dialog && typeof dialog.requestFullscreen === "function") {
        dialog.requestFullscreen().catch(() => {});
      }
    } else if (document.fullscreenElement === dialog) {
      document.exitFullscreen().catch(() => {});
    }
  }

  function toggleFullscreen(dialog) {
    if (!current) return;
    const active = current.isFullscreen || document.fullscreenElement === dialog;
    void applyFullscreen(dialog, !active);
  }

  function close() {
    const prev = current;
    current = null;
    stopLaserLoop();
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    const dialog = dialogEl();
    if (prev && typeof prev.setFullscreen === "function") {
      void prev.setFullscreen(Boolean(prev.priorFullscreen)).catch(() => {});
    }
    if (dialog && document.fullscreenElement === dialog) {
      document.exitFullscreen().catch(() => {});
    }
    if (dialog) {
      dialog.innerHTML = "";
      if (dialog.open) dialog.close();
    }
  }

  function wire() {
    if (wired) return;
    wired = true;
    const dialog = dialogEl();
    if (!dialog) return;
    dialog.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-presenter]");
      if (!btn || !current) return;
      const action = btn.dataset.presenter;
      if (action === "close") return close();
      if (action === "prev") return back();
      if (action === "next") return advance();
      if (action === "tool") return setTool(btn.dataset.presenterTool);
      if (action === "color") {
        current.inkColor = colorHex(btn.dataset.presenterColor);
        syncToolbarState();
        return;
      }
      if (action === "undo-ink") return undoInk();
      if (action === "clear-ink") return clearInk();
      if (action === "zoom-in") return adjustZoom(1);
      if (action === "zoom-out") return adjustZoom(-1);
      if (action === "zoom-reset") return resetZoom();
      if (action === "confirm-no") {
        current.confirmOpen = false;
        render();
        return;
      }
      if (action === "confirm-yes") {
        if (!current.hasAnswerKey) return;
        current.confirmOpen = false;
        current.view = "key";
        render();
        return;
      }
      if (action === "review-slides") {
        current.view = "slide";
        current.index = 0;
        current.confirmOpen = false;
        render();
        return;
      }
      if (action === "fullscreen") toggleFullscreen(dialog);
    });
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      if (current?.confirmOpen) {
        current.confirmOpen = false;
        render();
      } else {
        close();
      }
    });
    document.addEventListener("keydown", (event) => {
      if (!current || !dialog.open || current.confirmOpen) return;
      const key = event.key;
      const lower = key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && !event.altKey && lower === "z") {
        event.preventDefault();
        undoInk();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (key === "ArrowRight" || key === "PageDown") {
        event.preventDefault();
        advance();
      } else if (key === "ArrowLeft" || key === "PageUp") {
        event.preventDefault();
        back();
      } else if (key === " " && !event.target.closest("button")) {
        event.preventDefault();
        advance();
      } else if (lower === "f") {
        event.preventDefault();
        toggleFullscreen(dialog);
      } else if (lower === "v" || key === "1") {
        event.preventDefault();
        setTool("cursor");
      } else if (lower === "l" || key === "2") {
        event.preventDefault();
        setTool("laser");
      } else if (lower === "p" || key === "3") {
        event.preventDefault();
        setTool("pen");
      } else if (lower === "e" || key === "4") {
        event.preventDefault();
        setTool("eraser");
      } else if (lower === "c") {
        event.preventDefault();
        clearInk();
      } else if (key === "+" || key === "=") {
        event.preventDefault();
        adjustZoom(1);
      } else if (key === "-" || key === "_") {
        event.preventDefault();
        adjustZoom(-1);
      } else if (key === "0") {
        event.preventDefault();
        resetZoom();
      }
    });
    document.addEventListener("fullscreenchange", () => {
      if (current && dialog.open) {
        current.isFullscreen = document.fullscreenElement === dialog;
        syncToolbarState();
        requestAnimationFrame(syncCanvasSizes);
      }
    });
  }

  function open(item, subjectTitle = "", { readImage = null, setFullscreen = null } = {}) {
    wire();
    const dialog = dialogEl();
    if (!dialog || !item) return;
    const state = normalizeItem(item, subjectTitle);
    state.readImage = typeof readImage === "function" ? readImage : null;
    state.setFullscreen = typeof setFullscreen === "function" ? setFullscreen : null;
    current = state;
    render();
    if (!dialog.open) dialog.showModal();
    if (state.setFullscreen) {
      void state
        .setFullscreen(null)
        .then((res) => {
          if (current !== state) return;
          state.priorFullscreen = Boolean(res?.fullscreen);
          return applyFullscreen(dialog, true);
        })
        .catch(() => {
          if (current === state) void applyFullscreen(dialog, true);
        });
    } else if (typeof dialog.requestFullscreen === "function") {
      dialog.requestFullscreen().catch(() => {});
    }
    dialog.querySelector('[data-presenter="next"], [data-presenter="close"]')?.focus();
  }

  return { open, close };
})();
