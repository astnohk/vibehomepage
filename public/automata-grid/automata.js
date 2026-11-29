"use strict";

const canvas = document.querySelector("#automata-canvas");
const ctx = canvas.getContext("2d");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const COLS = 56;
const ROWS = 64;
const STEP_MS = 95;

// 0: 休止, 1: 減衰, 2: 活性 (Brian's Brain)
let grid = new Uint8Array(COLS * ROWS);
let nextGrid = new Uint8Array(COLS * ROWS);

let visible = true;
let pointerDown = false;
let rafId = 0;
let lastStep = 0;

function seedPattern(cx, cy, radius) {
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx * dx + dy * dy > radius * radius) continue;
      const x = (cx + dx + COLS) % COLS;
      const y = (cy + dy + ROWS) % ROWS;
      const pattern = ((dx * 7 + dy * 13) & 3) === 0 || (Math.abs(dx) + Math.abs(dy)) <= 1;
      if (pattern) grid[y * COLS + x] = 2;
    }
  }
}

function initGrid() {
  grid.fill(0);
  seedPattern(Math.floor(COLS * 0.35), Math.floor(ROWS * 0.32), 7);
  seedPattern(Math.floor(COLS * 0.65), Math.floor(ROWS * 0.68), 7);
  seedPattern(Math.floor(COLS * 0.5), Math.floor(ROWS * 0.5), 4);
}

function resize() {
  const width = Math.max(1, Math.floor(window.innerWidth));
  const height = Math.max(1, Math.floor(window.innerHeight));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

function stepAutomata() {
  let alive = 0;
  for (let y = 0; y < ROWS; y += 1) {
    const yUp = ((y - 1 + ROWS) % ROWS) * COLS;
    const yMid = y * COLS;
    const yDn = ((y + 1) % ROWS) * COLS;
    for (let x = 0; x < COLS; x += 1) {
      const idx = yMid + x;
      const state = grid[idx];
      if (state === 2) {
        nextGrid[idx] = 1;
      } else if (state === 1) {
        nextGrid[idx] = 0;
      } else {
        const xL = (x - 1 + COLS) % COLS;
        const xR = (x + 1) % COLS;
        let neighbors = 0;
        if (grid[yUp + xL] === 2) neighbors += 1;
        if (grid[yUp + x] === 2) neighbors += 1;
        if (grid[yUp + xR] === 2) neighbors += 1;
        if (grid[yMid + xL] === 2) neighbors += 1;
        if (grid[yMid + xR] === 2) neighbors += 1;
        if (grid[yDn + xL] === 2) neighbors += 1;
        if (grid[yDn + x] === 2) neighbors += 1;
        if (grid[yDn + xR] === 2) neighbors += 1;
        if (neighbors === 2) {
          nextGrid[idx] = 2;
          alive += 1;
        } else {
          nextGrid[idx] = 0;
        }
      }
    }
  }
  const swap = grid;
  grid = nextGrid;
  nextGrid = swap;
  if (alive < 12) {
    seedPattern(Math.floor(COLS * 0.5), Math.floor(ROWS * 0.5), 5);
  }
}

function render() {
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = "#101010";
  ctx.fillRect(0, 0, w, h);

  const cellW = w / COLS;
  const cellH = h / ROWS;
  const padX = Math.max(0.5, cellW * 0.14);
  const padY = Math.max(0.5, cellH * 0.14);

  ctx.strokeStyle = "rgb(224 255 224 / 7%)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= COLS; x += 8) {
    const px = Math.round(x * cellW) + 0.5;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
  }
  for (let y = 0; y <= ROWS; y += 8) {
    const py = Math.round(y * cellH) + 0.5;
    ctx.moveTo(0, py);
    ctx.lineTo(w, py);
  }
  ctx.stroke();

  for (let y = 0; y < ROWS; y += 1) {
    const row = y * COLS;
    for (let x = 0; x < COLS; x += 1) {
      const state = grid[row + x];
      if (state === 0) continue;
      const px = x * cellW + padX;
      const py = y * cellH + padY;
      const rw = Math.max(1, cellW - padX * 2);
      const rh = Math.max(1, cellH - padY * 2);
      ctx.fillStyle = state === 2 ? "#e0ffe0" : "rgb(224 255 224 / 36%)";
      ctx.fillRect(px, py, rw, rh);
    }
  }
}

function frame(now) {
  rafId = 0;
  if (!visible || document.hidden) return;
  if (!reducedMotion.matches && now - lastStep >= STEP_MS) {
    lastStep = now;
    stepAutomata();
    render();
  }
  if (!reducedMotion.matches) {
    rafId = window.requestAnimationFrame(frame);
  }
}

function schedule() {
  if (rafId !== 0 || !visible || document.hidden) return;
  rafId = window.requestAnimationFrame(frame);
}

function paintFromPointer(event) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const cx = Math.floor(((event.clientX - rect.left) / rect.width) * COLS);
  const cy = Math.floor(((event.clientY - rect.top) / rect.height) * ROWS);
  seedPattern(cx, cy, 2);
  render();
}

canvas.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  pointerDown = true;
  canvas.setPointerCapture(event.pointerId);
  paintFromPointer(event);
});

canvas.addEventListener("pointermove", (event) => {
  if (!pointerDown) return;
  paintFromPointer(event);
});

for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  canvas.addEventListener(type, () => {
    pointerDown = false;
  });
}

window.addEventListener("resize", () => {
  resize();
  render();
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && visible) schedule();
});

window.addEventListener("message", (event) => {
  if (event.origin !== window.location.origin || typeof event.data !== "object" || event.data === null) return;
  if (event.data.type === "portal:visibility") {
    visible = Boolean(event.data.visible);
    if (visible) schedule();
  }
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && window.parent !== window) {
    window.parent.postMessage({ type: "portal:escape" }, window.location.origin);
  }
});

reducedMotion.addEventListener("change", () => {
  if (reducedMotion.matches) {
    render();
  } else {
    schedule();
  }
});

resize();
initGrid();
for (let i = 0; i < 16; i += 1) stepAutomata();
render();
schedule();
