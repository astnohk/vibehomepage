"use strict";

const canvas = document.querySelector("#wave-canvas");
const ctx = canvas.getContext("2d");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const GRID = 128;
const DAMPING = 0.992;
let prev = new Float32Array(GRID * GRID);
let curr = new Float32Array(GRID * GRID);
let next = new Float32Array(GRID * GRID);

const offscreen = document.createElement("canvas");
offscreen.width = GRID;
offscreen.height = GRID;
const offCtx = offscreen.getContext("2d");
const imageData = offCtx.createImageData(GRID, GRID);
const pixels = imageData.data;

let visible = true;
let pointerDown = false;
let rafId = 0;
let tick = 0;

function resize() {
  const width = Math.max(1, Math.floor(window.innerWidth));
  const height = Math.max(1, Math.floor(window.innerHeight));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

function impulse(gx, gy, strength, radius = 3) {
  const r2 = radius * radius;
  const minY = Math.max(1, Math.floor(gy - radius));
  const maxY = Math.min(GRID - 2, Math.ceil(gy + radius));
  const minX = Math.max(1, Math.floor(gx - radius));
  const maxX = Math.min(GRID - 2, Math.ceil(gx + radius));
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const dx = x - gx;
      const dy = y - gy;
      const dist2 = dx * dx + dy * dy;
      if (dist2 <= r2) {
        const falloff = Math.cos((Math.sqrt(dist2) / radius) * (Math.PI * 0.5));
        curr[y * GRID + x] += strength * falloff;
      }
    }
  }
}

function stepSimulation() {
  tick += 1;
  const phase = tick * 0.055;
  const e1x = Math.round(GRID * 0.34);
  const e1y = Math.round(GRID * 0.42);
  const e2x = Math.round(GRID * 0.66);
  const e2y = Math.round(GRID * 0.58);
  curr[e1y * GRID + e1x] = Math.sin(phase) * 0.9;
  curr[e2y * GRID + e2x] = Math.sin(phase * 1.23 + 1.4) * 0.85;

  for (let y = 1; y < GRID - 1; y += 1) {
    const row = y * GRID;
    for (let x = 1; x < GRID - 1; x += 1) {
      const idx = row + x;
      const neighbors = curr[idx - 1] + curr[idx + 1] + curr[idx - GRID] + curr[idx + GRID];
      next[idx] = (neighbors * 0.5 - prev[idx]) * DAMPING;
    }
  }

  const swap = prev;
  prev = curr;
  curr = next;
  next = swap;
}

function render() {
  for (let i = 0; i < curr.length; i += 1) {
    const v = curr[i];
    const ridge = Math.min(1, Math.abs(v) * 1.65);
    const crest = v > 0 ? Math.min(1, v * 1.4) : 0;
    const p = i * 4;
    pixels[p] = Math.min(255, Math.round(16 + ridge * 176 + crest * 48));
    pixels[p + 1] = Math.min(255, Math.round(16 + ridge * 218 + crest * 21));
    pixels[p + 2] = Math.min(255, Math.round(16 + ridge * 176 + crest * 48));
    pixels[p + 3] = 255;
  }
  offCtx.putImageData(imageData, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(offscreen, 0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "rgb(224 255 224 / 22%)";
  ctx.lineWidth = 1;
  const cx1 = canvas.width * 0.34;
  const cy1 = canvas.height * 0.42;
  const cx2 = canvas.width * 0.66;
  const cy2 = canvas.height * 0.58;
  ctx.beginPath();
  ctx.arc(cx1, cy1, 6, 0, Math.PI * 2);
  ctx.moveTo(cx2 + 6, cy2);
  ctx.arc(cx2, cy2, 6, 0, Math.PI * 2);
  ctx.stroke();
}

function frame() {
  rafId = 0;
  if (!visible || document.hidden) return;
  if (!reducedMotion.matches) {
    stepSimulation();
  }
  render();
  if (!reducedMotion.matches) {
    rafId = window.requestAnimationFrame(frame);
  }
}

function schedule() {
  if (rafId !== 0 || !visible || document.hidden) return;
  rafId = window.requestAnimationFrame(frame);
}

function injectFromPointer(event, strength) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const gx = ((event.clientX - rect.left) / rect.width) * (GRID - 1);
  const gy = ((event.clientY - rect.top) / rect.height) * (GRID - 1);
  impulse(gx, gy, strength, 4);
  if (reducedMotion.matches) {
    stepSimulation();
    render();
  }
}

canvas.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  pointerDown = true;
  canvas.setPointerCapture(event.pointerId);
  injectFromPointer(event, 2.2);
});

canvas.addEventListener("pointermove", (event) => {
  if (!pointerDown) return;
  injectFromPointer(event, 1.3);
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
for (let i = 0; i < 42; i += 1) stepSimulation();
render();
schedule();
