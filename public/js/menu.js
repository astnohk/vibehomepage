"use strict";

const menu = document.querySelector(".content-frame");
const status = document.querySelector("#menu-reorder-status");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const animations = new Map();
let drag = null;

function getItems() {
  return Array.from(menu.children).filter((item) => item.classList.contains("menu-item"));
}

function getTop(item) {
  return item.getBoundingClientRect().top + window.scrollY;
}

function getPositions() {
  return new Map(getItems().map((item) => [item, getTop(item)]));
}

function clearMotion() {
  for (const animation of animations.values()) animation.cancel();
  animations.clear();
  for (const item of getItems()) item.style.removeProperty("transform");
}

function moveItem(item, from, to, animate = true) {
  animations.get(item)?.cancel();
  animations.delete(item);
  const transform = `translateY(${to}px)`;
  if (to === 0) item.style.removeProperty("transform");
  else item.style.transform = transform;
  if (!animate || reducedMotion.matches || Math.abs(from - to) < 0.5) return;

  const animation = item.animate(
    [{ transform: `translateY(${from}px)` }, { transform }],
    { duration: 1000, easing: "cubic-bezier(0.22, 0.61, 0.36, 1)" },
  );
  animations.set(item, animation);
  animation.onfinish = () => {
    if (animations.get(item) === animation) animations.delete(item);
  };
}

// ドラッグ中は要素を移動するだけで、DOM の順序は変更しない。
function renderOrder(pointerOffset = null, positions = getPositions()) {
  const first = drag.entries.get(drag.original[0]);
  let top = first.top - first.marginTop;
  for (const item of drag.order) {
    const entry = drag.entries.get(item);
    top += entry.marginTop;
    const followsPointer = item === drag.item && pointerOffset !== null;
    const offset = followsPointer ? pointerOffset : top - entry.top;
    if (drag.targets.get(item) !== offset) {
      moveItem(item, positions.get(item) - entry.top, offset, !followsPointer);
      drag.targets.set(item, offset);
    }
    top += entry.height + entry.marginBottom;
  }
}

function beginDrag(item, pointer = null) {
  if (drag) finishDrag(false);
  // 前回の移動途中でも、現在画面に見えている位置から引き継ぐ。
  const positions = getPositions();
  clearMotion();
  const original = getItems();
  const entries = new Map(original.map((element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return [element, {
      top: rect.top + window.scrollY,
      height: rect.height,
      marginTop: Number.parseFloat(style.marginTop),
      marginBottom: Number.parseFloat(style.marginBottom),
    }];
  }));
  drag = {
    item, original, entries, order: [...original], targets: new Map(),
    pointerId: pointer?.pointerId ?? null,
    pointerY: pointer?.clientY ?? 0,
    grabOffset: pointer ? pointer.clientY + window.scrollY - positions.get(item) : 0,
  };
  item.classList.add("is-dragging");
  item.setAttribute("aria-pressed", "true");
  item.focus({ preventScroll: true });
  renderOrder(pointer ? positions.get(item) - entries.get(item).top : null, positions);
  status.textContent = `${item.textContent.trim()}を選びました。`;
}

function updatePointer(clientY) {
  drag.pointerY = clientY;
  const entry = drag.entries.get(drag.item);
  const first = drag.entries.get(drag.original[0]);
  const last = drag.entries.get(drag.original.at(-1));
  const top = Math.max(first.top, Math.min(
    clientY + window.scrollY - drag.grabOffset,
    last.top + last.height - entry.height,
  ));
  const others = drag.original.filter((item) => item !== drag.item);
  let index = drag.original.indexOf(drag.item);
  // 高さが異なる項目も端まで動かせるよう、移動方向の先端で判定する。
  if (top < entry.top) {
    while (index > 0) {
      const previous = drag.entries.get(others[index - 1]);
      if (top >= previous.top + previous.height / 2) break;
      index -= 1;
    }
  } else {
    while (index < others.length) {
      const next = drag.entries.get(others[index]);
      if (top + entry.height <= next.top + next.height / 2) break;
      index += 1;
    }
  }
  drag.order = [...others];
  drag.order.splice(index, 0, drag.item);
  renderOrder(top - entry.top);
}

function finishDrag(commit) {
  if (!drag) return;
  const { item, order, pointerId } = drag;
  const positions = getPositions();
  clearMotion();
  // 確定したときだけ DOM を並べ替え、Tab キーや読み上げの順序もそろえる。
  const hadFocus = document.activeElement === item;
  drag = null;
  if (commit) menu.insertBefore(item, order[order.indexOf(item) + 1] ?? null);
  if (hadFocus) item.focus({ preventScroll: true });
  item.classList.remove("is-dragging");
  item.setAttribute("aria-pressed", "false");
  if (pointerId !== null && item.hasPointerCapture(pointerId)) item.releasePointerCapture(pointerId);
  for (const element of getItems()) moveItem(element, positions.get(element) - getTop(element), 0);
  status.textContent = commit
    ? `${item.textContent.trim()}を${getItems().indexOf(item) + 1}番目に移動しました。`
    : "並べ替えを取り消しました。";
}

function prepareItem(item) {
  item.setAttribute("role", "button");
  item.tabIndex = 0;
  item.setAttribute("aria-pressed", "false");
  item.setAttribute("aria-describedby", "menu-reorder-help");
  item.title = "ドラッグして上下を入れ替える";
}

/** 項目名をテキストとして末尾へ追加し、作成した要素を返す。 */
export function addMenuItem(label) {
  if (typeof label !== "string" || label.trim() === "") {
    throw new TypeError("項目名には空でない文字列を指定する。");
  }
  finishDrag(false);
  const item = document.createElement("div");
  item.className = "menu-item";
  const text = document.createElement("span");
  text.className = "menu-text";
  text.textContent = label;
  item.append(text);
  prepareItem(item);
  menu.append(item);
  return item;
}

for (const item of getItems()) prepareItem(item);

menu.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  const item = event.target.closest(".menu-item");
  if (!item || item.parentElement !== menu) return;
  event.preventDefault();
  beginDrag(item, event);
  item.setPointerCapture(event.pointerId);
});

menu.addEventListener("pointermove", (event) => {
  if (drag?.pointerId === event.pointerId) updatePointer(event.clientY);
});

menu.addEventListener("pointerup", (event) => {
  if (drag?.pointerId !== event.pointerId) return;
  updatePointer(event.clientY);
  const rect = menu.getBoundingClientRect();
  finishDrag(event.clientX >= rect.left && event.clientX <= rect.right
    && event.clientY >= rect.top && event.clientY <= rect.bottom);
});

for (const type of ["pointercancel", "lostpointercapture"]) {
  menu.addEventListener(type, (event) => {
    if (drag?.pointerId === event.pointerId) finishDrag(false);
  });
}

document.addEventListener("keydown", (event) => {
  if (drag && (event.key === "Escape" || event.key === "Tab")) {
    if (event.key === "Escape") event.preventDefault();
    finishDrag(false);
    return;
  }
  const item = event.target.closest(".menu-item");
  if (!item || item.parentElement !== menu || (drag && drag.pointerId !== null)) return;
  if (event.key === " " || event.key === "Enter") {
    event.preventDefault();
    if (event.repeat) return;
    if (drag) finishDrag(true);
    else beginDrag(item);
  } else if (drag && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    event.preventDefault();
    const index = drag.order.indexOf(item);
    const next = index + (event.key === "ArrowUp" ? -1 : 1);
    if (next < 0 || next >= drag.order.length) return;
    drag.order.splice(index, 1);
    drag.order.splice(next, 0, item);
    renderOrder();
    status.textContent = `${item.textContent.trim()}を${next + 1}番目に移動します。`;
  }
});

menu.addEventListener("focusout", (event) => {
  if (drag?.pointerId === null && event.relatedTarget !== drag.item) finishDrag(false);
});
window.addEventListener("scroll", () => {
  if (drag && drag.pointerId !== null) updatePointer(drag.pointerY);
});
function resetLayout() {
  finishDrag(false);
  clearMotion();
}

window.addEventListener("resize", resetLayout);
window.addEventListener("blur", () => finishDrag(false));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) finishDrag(false);
});
new ResizeObserver(resetLayout).observe(menu);
reducedMotion.addEventListener("change", () => {
  if (!reducedMotion.matches) return;
  for (const animation of animations.values()) animation.cancel();
  animations.clear();
});
