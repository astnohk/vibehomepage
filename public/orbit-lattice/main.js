"use strict";

export function mount(container, context) {
  const shadow = container.shadowRoot ?? container.attachShadow({ mode: "open" });
  shadow.replaceChildren();

  const style = document.createElement("style");
  style.textContent = `
    :host {
      display: block;
      width: 100%;
      height: 100%;
      background: #101010;
    }
    canvas {
      display: block;
      width: 100%;
      height: 100%;
      cursor: crosshair;
      touch-action: none;
    }
  `;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-label", "軌道節点の連関シミュレーション");
  shadow.append(style, canvas);

  const ctx = canvas.getContext("2d");
  let width = Math.max(1, Math.floor(context.width));
  let height = Math.max(1, Math.floor(context.height));
  canvas.width = width;
  canvas.height = height;

  let expanded = Boolean(context.expanded);
  let visible = context.visible ?? true;
  let reducedMotion = Boolean(context.reducedMotion);
  let rafId = 0;
  let time = 0;
  let attractor = null;

  const nodeCount = 26;
  const nodes = Array.from({ length: nodeCount }, (_, index) => {
    const ring = (index % 4) + 1;
    const baseRadius = 0.11 + ring * 0.085;
    return {
      angle: (index / nodeCount) * Math.PI * 2,
      speed: (0.004 + (index % 5) * 0.0017) * (index % 2 === 0 ? 1 : -1),
      radiusX: baseRadius,
      radiusY: baseRadius * (0.72 + (index % 3) * 0.16),
      phase: index * 0.71,
      x: width * 0.5,
      y: height * 0.5,
      offsetX: 0,
      offsetY: 0,
    };
  });

  function updatePositions() {
    const cx = width * 0.5;
    const cy = height * 0.5;
    const scale = Math.min(width, height);
    for (const node of nodes) {
      if (!reducedMotion) {
        node.angle += node.speed;
      }
      const wobble = Math.sin(time * 0.015 + node.phase) * 0.03;
      const targetX = cx + Math.cos(node.angle) * (node.radiusX + wobble) * scale;
      const targetY = cy + Math.sin(node.angle * 1.15 + node.phase * 0.25) * (node.radiusY - wobble) * scale;

      if (attractor) {
        const dx = attractor.x - (targetX + node.offsetX);
        const dy = attractor.y - (targetY + node.offsetY);
        const dist = Math.hypot(dx, dy);
        if (dist > 1 && dist < scale * 0.42) {
          const pull = (1 - dist / (scale * 0.42)) * 18;
          node.offsetX += (dx / dist) * pull * 0.14;
          node.offsetY += (dy / dist) * pull * 0.14;
        }
      }
      node.offsetX *= 0.94;
      node.offsetY *= 0.94;
      node.x = targetX + node.offsetX;
      node.y = targetY + node.offsetY;
    }
  }

  function render() {
    ctx.fillStyle = "#101010";
    ctx.fillRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * 0.5;
    const scale = Math.min(width, height);

    ctx.strokeStyle = "rgb(224 255 224 / 12%)";
    ctx.lineWidth = 1;
    for (let ring = 1; ring <= 4; ring += 1) {
      const r = (0.11 + ring * 0.085) * scale;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r, r * 0.84, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    const linkDist = scale * 0.27;
    ctx.lineWidth = 1;
    for (let i = 0; i < nodes.length; i += 1) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j += 1) {
        const b = nodes[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < linkDist) {
          const alpha = (1 - dist / linkDist) * 0.62;
          ctx.strokeStyle = `rgb(224 255 224 / ${(alpha * 100).toFixed(1)}%)`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    for (const node of nodes) {
      ctx.fillStyle = "rgb(224 255 224 / 24%)";
      ctx.beginPath();
      ctx.arc(node.x, node.y, 6.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#e0ffe0";
      ctx.beginPath();
      ctx.arc(node.x, node.y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    if (expanded && attractor) {
      ctx.strokeStyle = "rgb(224 255 224 / 55%)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(attractor.x, attractor.y, 14, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function frame() {
    rafId = 0;
    if (!visible || document.hidden) return;
    if (!reducedMotion) {
      time += 1;
    }
    updatePositions();
    render();
    if (!reducedMotion) {
      rafId = window.requestAnimationFrame(frame);
    }
  }

  function schedule() {
    if (rafId !== 0 || !visible || document.hidden) return;
    rafId = window.requestAnimationFrame(frame);
  }

  function toLocal(event) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((event.clientX - rect.left) / rect.width) * width,
      y: ((event.clientY - rect.top) / rect.height) * height,
    };
  }

  function onPointerMove(event) {
    if (!expanded) return;
    attractor = toLocal(event);
    if (reducedMotion) {
      updatePositions();
      render();
    }
  }

  function onPointerDown(event) {
    if (!expanded || !event.isPrimary || event.button !== 0) return;
    const point = toLocal(event);
    if (!point) return;
    attractor = point;
    for (const node of nodes) {
      const dx = node.x - point.x;
      const dy = node.y - point.y;
      const dist = Math.max(20, Math.hypot(dx, dy));
      if (dist < Math.min(width, height) * 0.45) {
        node.offsetX += (dx / dist) * 28;
        node.offsetY += (dy / dist) * 28;
      }
    }
    if (reducedMotion) {
      updatePositions();
      render();
    }
  }

  function onPointerLeave() {
    attractor = null;
  }

  function onVisibilityChange() {
    if (!document.hidden && visible) schedule();
  }

  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerleave", onPointerLeave);
  document.addEventListener("visibilitychange", onVisibilityChange);

  updatePositions();
  render();
  schedule();

  return {
    setExpanded(nextExpanded) {
      expanded = Boolean(nextExpanded);
      if (!expanded) attractor = null;
    },
    setVisible(nextVisible) {
      visible = Boolean(nextVisible);
      if (visible) schedule();
      else if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    setReducedMotion(nextReduced) {
      reducedMotion = Boolean(nextReduced);
      if (reducedMotion && rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
        render();
      } else if (!reducedMotion) {
        schedule();
      }
    },
    resize(nextWidth, nextHeight) {
      width = Math.max(1, Math.floor(nextWidth));
      height = Math.max(1, Math.floor(nextHeight));
      canvas.width = width;
      canvas.height = height;
      updatePositions();
      render();
    },
    unmount() {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      shadow.replaceChildren();
    },
  };
}
