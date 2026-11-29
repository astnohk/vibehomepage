"use strict";

const frame = document.querySelector(".content-frame");
const stage = document.querySelector(".world-stage");
const status = document.querySelector("#menu-reorder-status");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const SHRUNK_SCALE = 0.36;
const GAP = 20;
const DRAG_THRESHOLD = 8;

const recordsBySlot = new Map();
const recordsById = new Map();
let expandedRecord = null;
let pointerSession = null;

const visibilityObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const record = recordsBySlot.get(entry.target);
    if (!record) continue;
    record.visible = entry.isIntersecting;
    syncVisibility(record);
  }
}, { threshold: 0.01 });

function syncVisibility(record) {
  if (record.handle && typeof record.handle.setVisible === "function") {
    record.handle.setVisible(record.visible);
  }
  if (record.iframe && record.sameOrigin) {
    record.iframe.contentWindow?.postMessage(
      { type: "portal:visibility", visible: record.visible },
      window.location.origin,
    );
  }
}

function getOrderedRecords() {
  const ordered = [];
  for (const child of stage.children) {
    const record = recordsBySlot.get(child);
    if (record) ordered.push(record);
  }
  return ordered;
}

function resolveScale(record, stageWidth) {
  const maxScale = Math.max(0.1, stageWidth / record.logicalWidth);
  if (record === expandedRecord) {
    return Math.min(1, maxScale);
  }
  return Math.min(SHRUNK_SCALE, maxScale);
}

function overlaps(ax, ay, aw, ah, bx, by, bw, bh) {
  return (
    ax < bx + bw + GAP - 0.5
    && ax + aw + GAP - 0.5 > bx
    && ay < by + bh + GAP - 0.5
    && ay + ah + GAP - 0.5 > by
  );
}

function computePacking(orderedRecords, stageWidth) {
  const placed = [];
  const layoutMap = new Map();
  let maxBottom = 0;

  for (const record of orderedRecords) {
    const scale = resolveScale(record, stageWidth);
    const width = Math.round(record.logicalWidth * scale);
    const height = Math.round(record.logicalHeight * scale);

    const seen = new Set();
    const candidates = [];
    const addCandidate = (x, y) => {
      const rx = Math.round(x);
      const ry = Math.round(y);
      const key = `${rx},${ry}`;
      if (seen.has(key)) return;
      seen.add(key);
      candidates.push({ x: rx, y: ry });
    };

    addCandidate(0, 0);
    for (const box of placed) {
      addCandidate(box.x + box.width + GAP, box.y);
      addCandidate(box.x, box.y + box.height + GAP);
      addCandidate(0, box.y + box.height + GAP);
    }

    let best = null;
    for (const candidate of candidates) {
      if (candidate.x > 0 && candidate.x + width > stageWidth + 0.5) continue;
      let blocked = false;
      for (const box of placed) {
        if (overlaps(candidate.x, candidate.y, width, height, box.x, box.y, box.width, box.height)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      if (
        best === null
        || candidate.y < best.y
        || (candidate.y === best.y && candidate.x < best.x)
      ) {
        best = candidate;
      }
    }

    if (best === null) {
      best = { x: 0, y: Math.round(maxBottom + (placed.length > 0 ? GAP : 0)) };
    }

    const entry = { x: best.x, y: best.y, width, height, scale };
    placed.push(entry);
    layoutMap.set(record, entry);
    if (entry.y + entry.height > maxBottom) {
      maxBottom = entry.y + entry.height;
    }
  }

  return { layoutMap, totalHeight: maxBottom };
}

function applyLayout(instant = false) {
  const stageWidth = Math.max(1, stage.clientWidth);
  const ordered = pointerSession?.dragging ? pointerSession.order : getOrderedRecords();
  const { layoutMap, totalHeight } = computePacking(ordered, stageWidth);

  if (instant) {
    for (const record of ordered) record.slot.classList.add("is-instant");
  }

  for (const record of ordered) {
    const pos = layoutMap.get(record);
    record.x = pos.x;
    record.y = pos.y;
    record.width = pos.width;
    record.height = pos.height;
    record.scale = pos.scale;

    record.slot.style.width = `${pos.width}px`;
    record.slot.style.height = `${pos.height}px`;
    record.viewport.style.transform = `scale(${pos.scale})`;
    if (!(pointerSession?.dragging && pointerSession.record === record)) {
      record.slot.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
    }
  }

  stage.style.height = `${Math.max(240, Math.ceil(totalHeight))}px`;

  if (instant) {
    void stage.offsetHeight;
    for (const record of ordered) record.slot.classList.remove("is-instant");
  }
}

function setExpanded(targetRecord) {
  if (pointerSession?.dragging) cancelPointerSession();
  if (expandedRecord === targetRecord) return;

  if (expandedRecord) {
    expandedRecord.slot.dataset.expanded = "false";
    expandedRecord.cover.setAttribute("aria-expanded", "false");
    expandedRecord.cover.tabIndex = 0;
    expandedRecord.collapseButton.tabIndex = -1;
    expandedRecord.handle?.setExpanded?.(false);
  }

  expandedRecord = targetRecord;

  if (expandedRecord) {
    expandedRecord.slot.dataset.expanded = "true";
    expandedRecord.cover.setAttribute("aria-expanded", "true");
    expandedRecord.cover.tabIndex = -1;
    expandedRecord.collapseButton.tabIndex = 0;
    expandedRecord.handle?.setExpanded?.(true);
    status.textContent = `${expandedRecord.title}を拡大しました。`;
  } else {
    status.textContent = "縮小表示へ戻しました。";
  }

  applyLayout(false);
}

function renderSlotError(viewport, message) {
  viewport.replaceChildren();
  const text = document.createElement("p");
  text.className = "world-error";
  text.textContent = message;
  viewport.append(text);
}

function validateDefinition(definition) {
  if (typeof definition !== "object" || definition === null) {
    throw new TypeError("項目の定義はオブジェクトで指定する。");
  }
  const { id, title, type, src, width, height } = definition;
  if (typeof id !== "string" || id.trim() === "") {
    throw new TypeError("id には空でない文字列を指定する。");
  }
  const normalizedId = id.trim();
  if (recordsById.has(normalizedId)) {
    throw new Error(`同じ id の項目が既に存在する: ${normalizedId}`);
  }
  if (typeof title !== "string" || title.trim() === "") {
    throw new TypeError("title には空でない文字列を指定する。");
  }
  if (type !== "iframe" && type !== "module") {
    throw new TypeError("type には iframe または module を指定する。");
  }
  if (typeof src !== "string" || src.trim() === "") {
    throw new TypeError("src には参照先パスを指定する。");
  }
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    throw new TypeError("width と height には正の数値を指定する。");
  }
  const resolved = new URL(src, window.location.href);
  if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
    throw new TypeError("参照先には HTTP または HTTPS のパスを指定する。");
  }
  return {
    id: normalizedId,
    title: title.trim(),
    type,
    url: resolved,
    sameOrigin: resolved.origin === window.location.origin,
    logicalWidth: Math.round(width),
    logicalHeight: Math.round(height),
  };
}

async function mountWorld(record) {
  if (record.type === "iframe") {
    const iframe = document.createElement("iframe");
    iframe.className = "world-frame";
    iframe.src = record.url.href;
    iframe.title = record.title;
    iframe.loading = "eager";
    iframe.addEventListener("load", () => syncVisibility(record));
    iframe.addEventListener("error", () => {
      renderSlotError(record.viewport, "コンテンツを読み込めませんでした。");
    });
    record.iframe = iframe;
    record.viewport.append(iframe);
    return;
  }

  const mountRoot = document.createElement("div");
  mountRoot.className = "world-mount";
  record.viewport.append(mountRoot);

  try {
    const mod = await import(record.url.href);
    if (typeof mod.mount !== "function") {
      throw new TypeError("mount 関数が見つかりません。");
    }
    if (!recordsById.has(record.id)) return;
    const handle = await mod.mount(mountRoot, {
      id: record.id,
      title: record.title,
      width: record.logicalWidth,
      height: record.logicalHeight,
      expanded: record === expandedRecord,
      visible: record.visible,
      reducedMotion: reducedMotion.matches,
    });
    if (!recordsById.has(record.id)) {
      handle?.unmount?.();
      return;
    }
    record.handle = handle ?? null;
  } catch (error) {
    console.error(error);
    renderSlotError(record.viewport, "コンテンツを読み込めませんでした。");
  }
}

/** 独立ページ型またはモジュール型の展示項目を末尾へ追加する。 */
export function addWorld(definition, { instant = false } = {}) {
  const info = validateDefinition(definition);

  const slot = document.createElement("div");
  slot.className = "world-slot";
  slot.dataset.worldId = info.id;
  slot.dataset.worldType = info.type;
  slot.dataset.expanded = "false";

  const clip = document.createElement("div");
  clip.className = "world-clip";

  const viewport = document.createElement("div");
  viewport.className = "world-viewport";
  viewport.style.width = `${info.logicalWidth}px`;
  viewport.style.height = `${info.logicalHeight}px`;
  clip.append(viewport);

  const cover = document.createElement("button");
  cover.type = "button";
  cover.className = "world-cover";
  cover.setAttribute("aria-label", `${info.title}を拡大して操作する`);
  cover.setAttribute("aria-expanded", "false");
  cover.setAttribute("aria-describedby", "menu-reorder-help");

  const collapseButton = document.createElement("button");
  collapseButton.type = "button";
  collapseButton.className = "world-collapse";
  collapseButton.textContent = "×";
  collapseButton.setAttribute("aria-label", `${info.title}を縮小表示へ戻す`);
  collapseButton.tabIndex = -1;

  slot.append(clip, cover, collapseButton);
  stage.append(slot);

  const record = {
    ...info,
    slot,
    viewport,
    cover,
    collapseButton,
    handle: null,
    iframe: null,
    visible: true,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    scale: SHRUNK_SCALE,
  };

  recordsBySlot.set(slot, record);
  recordsById.set(record.id, record);
  visibilityObserver.observe(slot);

  applyLayout(instant);
  void mountWorld(record);
  return slot;
}

/** 指定した id の展示項目を取り除き、資源を解放する。 */
export function removeWorld(id) {
  const record = recordsById.get(id);
  if (!record) return false;
  if (pointerSession?.record === record) cancelPointerSession();
  if (expandedRecord === record) expandedRecord = null;
  visibilityObserver.unobserve(record.slot);
  record.handle?.unmount?.();
  record.slot.remove();
  recordsBySlot.delete(record.slot);
  recordsById.delete(id);
  applyLayout(false);
  return true;
}

function captureSlotCenters(orderedRecords) {
  const stageWidth = Math.max(1, stage.clientWidth);
  const { layoutMap } = computePacking(orderedRecords, stageWidth);
  return orderedRecords.map((record) => {
    const box = layoutMap.get(record);
    return {
      x: box.x + box.width * 0.5,
      y: box.y + box.height * 0.5,
    };
  });
}

function updateDragOrder(dragX, dragY) {
  const { record, order, slotCenters, originalOthers } = pointerSession;
  const centerX = dragX + record.width * 0.5;
  const centerY = dragY + record.height * 0.5;

  let nearestIndex = order.indexOf(record);
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < slotCenters.length; i += 1) {
    const dx = centerX - slotCenters[i].x;
    const dy = centerY - slotCenters[i].y;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      nearestIndex = i;
    }
  }

  const currentIndex = order.indexOf(record);
  if (nearestIndex !== currentIndex) {
    const nextOrder = [...originalOthers];
    nextOrder.splice(nearestIndex, 0, record);
    pointerSession.order = nextOrder;
    applyLayout(false);
  }
}

function cancelPointerSession() {
  if (!pointerSession) return;
  const { record, pointerId, dragging } = pointerSession;
  pointerSession = null;
  record.slot.classList.remove("is-dragging");
  if (record.cover.hasPointerCapture(pointerId)) {
    record.cover.releasePointerCapture(pointerId);
  }
  if (dragging) {
    applyLayout(false);
    status.textContent = "並べ替えを取り消しました。";
  }
}

function commitDragOrder(record, order) {
  const nextRecord = order[order.indexOf(record) + 1] ?? null;
  stage.insertBefore(record.slot, nextRecord ? nextRecord.slot : null);
  const position = getOrderedRecords().indexOf(record) + 1;
  status.textContent = `${record.title}を${position}番目に移動しました。`;
}

stage.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  const cover = event.target.closest(".world-cover");
  if (!cover) return;
  const slot = cover.closest(".world-slot");
  const record = recordsBySlot.get(slot);
  if (!record || record === expandedRecord) return;

  event.preventDefault();
  cover.focus({ preventScroll: true });
  cover.setPointerCapture(event.pointerId);

  const slotRect = slot.getBoundingClientRect();
  pointerSession = {
    record,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: event.clientX - slotRect.left,
    offsetY: event.clientY - slotRect.top,
    dragging: false,
    order: getOrderedRecords(),
  };
});

stage.addEventListener("pointermove", (event) => {
  if (!pointerSession || pointerSession.pointerId !== event.pointerId) return;
  const dx = event.clientX - pointerSession.startX;
  const dy = event.clientY - pointerSession.startY;

  if (!pointerSession.dragging) {
    if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (expandedRecord) {
      setExpanded(null);
      const rect = pointerSession.record.slot.getBoundingClientRect();
      pointerSession.offsetX = event.clientX - rect.left;
      pointerSession.offsetY = event.clientY - rect.top;
    }
    pointerSession.dragging = true;
    const baseOrder = getOrderedRecords();
    pointerSession.order = baseOrder;
    pointerSession.originalOthers = baseOrder.filter((item) => item !== pointerSession.record);
    pointerSession.slotCenters = captureSlotCenters(baseOrder);
    pointerSession.record.slot.classList.add("is-dragging");
  }

  const stageRect = stage.getBoundingClientRect();
  const maxX = Math.max(0, stageRect.width - pointerSession.record.width);
  const dragX = Math.max(0, Math.min(maxX, event.clientX - stageRect.left - pointerSession.offsetX));
  const dragY = Math.max(0, event.clientY - stageRect.top - pointerSession.offsetY);
  pointerSession.record.slot.style.transform = `translate(${dragX}px, ${dragY}px)`;
  updateDragOrder(dragX, dragY);
});

stage.addEventListener("pointerup", (event) => {
  if (!pointerSession || pointerSession.pointerId !== event.pointerId) return;
  const session = pointerSession;
  pointerSession = null;

  if (session.record.cover.hasPointerCapture(session.pointerId)) {
    session.record.cover.releasePointerCapture(session.pointerId);
  }
  session.record.slot.classList.remove("is-dragging");

  if (!session.dragging) {
    setExpanded(session.record);
    return;
  }

  const frameRect = frame.getBoundingClientRect();
  const insideFrame = (
    event.clientX >= frameRect.left
    && event.clientX <= frameRect.right
    && event.clientY >= frameRect.top
    && event.clientY <= frameRect.bottom
  );
  if (insideFrame) {
    commitDragOrder(session.record, session.order);
  } else {
    status.textContent = "並べ替えを取り消しました。";
  }
  applyLayout(false);
});

for (const type of ["pointercancel", "lostpointercapture"]) {
  stage.addEventListener(type, (event) => {
    if (pointerSession?.pointerId === event.pointerId) {
      cancelPointerSession();
    }
  });
}

stage.addEventListener("click", (event) => {
  const collapseButton = event.target.closest(".world-collapse");
  if (!collapseButton) return;
  const slot = collapseButton.closest(".world-slot");
  const record = recordsBySlot.get(slot);
  if (record && record === expandedRecord) {
    setExpanded(null);
    record.cover.focus({ preventScroll: true });
  }
});

document.addEventListener("pointerdown", (event) => {
  if (!expandedRecord) return;
  const clickedSlot = event.target.closest(".world-slot");
  if (!clickedSlot) {
    setExpanded(null);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (pointerSession?.dragging) {
      event.preventDefault();
      cancelPointerSession();
      return;
    }
    if (expandedRecord) {
      event.preventDefault();
      const target = expandedRecord;
      setExpanded(null);
      target.cover.focus({ preventScroll: true });
      return;
    }
  }

  const cover = event.target.closest?.(".world-cover");
  if (!cover) return;
  const slot = cover.closest(".world-slot");
  const record = recordsBySlot.get(slot);
  if (!record || record === expandedRecord) return;

  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    if (!event.repeat) setExpanded(record);
    return;
  }

  if (event.shiftKey && ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"].includes(event.key)) {
    event.preventDefault();
    const ordered = getOrderedRecords();
    const index = ordered.indexOf(record);
    const delta = (event.key === "ArrowLeft" || event.key === "ArrowUp") ? -1 : 1;
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= ordered.length) return;
    if (delta < 0) {
      stage.insertBefore(record.slot, ordered[nextIndex].slot);
    } else {
      stage.insertBefore(record.slot, ordered[nextIndex].slot.nextElementSibling);
    }
    record.cover.focus({ preventScroll: true });
    applyLayout(false);
    status.textContent = `${record.title}を${nextIndex + 1}番目に移動しました。`;
  }
});

window.addEventListener("message", (event) => {
  if (event.origin !== window.location.origin || typeof event.data !== "object" || event.data === null) return;
  if (event.data.type === "portal:escape" && expandedRecord) {
    const target = expandedRecord;
    setExpanded(null);
    target.cover.focus({ preventScroll: true });
  }
});

window.addEventListener("blur", () => {
  if (pointerSession?.dragging) cancelPointerSession();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && pointerSession?.dragging) cancelPointerSession();
});

let lastStageWidth = stage.clientWidth;
new ResizeObserver(() => {
  const nextWidth = stage.clientWidth;
  if (Math.abs(nextWidth - lastStageWidth) < 0.5) return;
  lastStageWidth = nextWidth;
  if (pointerSession?.dragging) cancelPointerSession();
  applyLayout(true);
}).observe(stage);

reducedMotion.addEventListener("change", () => {
  for (const record of getOrderedRecords()) {
    record.handle?.setReducedMotion?.(reducedMotion.matches);
  }
});

async function initPortal() {
  const manifestUrl = stage.dataset.manifest;
  if (!manifestUrl) return;
  try {
    const response = await fetch(manifestUrl);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const items = await response.json();
    if (!Array.isArray(items)) {
      throw new TypeError("一覧の形式が不正です。");
    }
    for (const item of items) {
      addWorld(item, { instant: true });
    }
  } catch (error) {
    console.error(error);
    const notice = document.createElement("p");
    notice.className = "portal-error";
    notice.textContent = "コンテンツ一覧を読み込めませんでした。";
    stage.replaceChildren(notice);
  }
}

void initPortal();
