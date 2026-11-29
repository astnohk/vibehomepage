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
  canvas.setAttribute("aria-label", "ベクトル流場の粒子シミュレーション");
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
  let phase = 0;
  let polarity = 1;
  let vortex = null;

  const count = 180;
  const particles = Array.from({ length: count }, (_, index) => {
    const u = ((index * 37) % count) / count;
    const v = ((index * 73) % count) / count;
    return {
      x: u * width,
      y: v * height,
      prevX: u * width,
      prevY: v * height,
      life: 40 + (index % 140),
    };
  });

  ctx.fillStyle = "#101010";
  ctx.fillRect(0, 0, width, height);

  function fieldAngle(x, y) {
    const nx = (x / width) * Math.PI * 2.2;
    const ny = (y / height) * Math.PI * 2.2;
    let angle = (Math.sin(nx + phase) + Math.cos(ny - phase * 0.7)) * Math.PI * polarity;
    if (vortex) {
      const dx = x - vortex.x;
      const dy = y - vortex.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1 && dist < Math.min(width, height) * 0.45) {
        const influence = 1 - dist / (Math.min(width, height) * 0.45);
        const tangent = Math.atan2(dy, dx) + (Math.PI * 0.5) * polarity;
        angle = angle * (1 - influence) + tangent * influence;
      }
    }
    return angle;
  }

  function resetParticle(particle, index) {
    const seed = (index * 53 + Math.floor(phase * 100)) % 997;
    particle.x = ((seed * 17) % 1000) / 1000 * width;
    particle.y = ((seed * 31) % 1000) / 1000 * height;
    particle.prevX = particle.x;
    particle.prevY = particle.y;
    particle.life = 90 + (seed % 110);
  }

  function stepAndRender() {
    ctx.fillStyle = "rgb(16 16 16 / 10%)";
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "rgb(224 255 224 / 64%)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      p.prevX = p.x;
      p.prevY = p.y;
      const angle = fieldAngle(p.x, p.y);
      p.x += Math.cos(angle) * 2.1;
      p.y += Math.sin(angle) * 2.1;
      p.life -= 1;

      if (p.x < 0 || p.x > width || p.y < 0 || p.y > height || p.life <= 0) {
        resetParticle(p, i);
        continue;
      }
      ctx.moveTo(p.prevX, p.prevY);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    if (expanded && vortex) {
      ctx.strokeStyle = "rgb(224 255 224 / 45%)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(vortex.x, vortex.y, 16, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function renderStatic() {
    ctx.fillStyle = "#101010";
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "rgb(224 255 224 / 52%)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    const stepX = width / 16;
    const stepY = height / 11;
    for (let y = stepY * 0.5; y < height; y += stepY) {
      for (let x = stepX * 0.5; x < width; x += stepX) {
        const a = fieldAngle(x, y);
        const len = Math.min(stepX, stepY) * 0.34;
        ctx.moveTo(x - Math.cos(a) * len, y - Math.sin(a) * len);
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      }
    }
    ctx.stroke();
  }

  function frame() {
    rafId = 0;
    if (!visible || document.hidden) return;
    if (reducedMotion) {
      renderStatic();
      return;
    }
    phase += 0.006;
    stepAndRender();
    rafId = window.requestAnimationFrame(frame);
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
    vortex = toLocal(event);
    if (reducedMotion) renderStatic();
  }

  function onPointerDown(event) {
    if (!expanded || !event.isPrimary || event.button !== 0) return;
    polarity *= -1;
    vortex = toLocal(event);
    if (reducedMotion) renderStatic();
  }

  function onPointerLeave() {
    vortex = null;
  }

  function onVisibilityChange() {
    if (!document.hidden && visible) schedule();
  }

  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerleave", onPointerLeave);
  document.addEventListener("visibilitychange", onVisibilityChange);

  if (reducedMotion) {
    renderStatic();
  } else {
    for (let i = 0; i < 24; i += 1) {
      phase += 0.006;
      stepAndRender();
    }
    schedule();
  }

  return {
    setExpanded(nextExpanded) {
      expanded = Boolean(nextExpanded);
      if (!expanded) vortex = null;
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
      if (reducedMotion) {
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        renderStatic();
      } else {
        schedule();
      }
    },
    resize(nextWidth, nextHeight) {
      width = Math.max(1, Math.floor(nextWidth));
      height = Math.max(1, Math.floor(nextHeight));
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = "#101010";
      ctx.fillRect(0, 0, width, height);
      if (reducedMotion) renderStatic();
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
