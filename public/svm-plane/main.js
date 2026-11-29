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
      color: #e0ffe0;
    }
    .root {
      position: relative;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #101010;
    }
    canvas {
      display: block;
      width: 100%;
      height: 100%;
      cursor: crosshair;
      touch-action: none;
    }
    .top-bar {
      position: absolute;
      top: 10px;
      left: 12px;
      right: 48px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      pointer-events: none;
    }
    .top-bar > * {
      pointer-events: auto;
    }
    .panel {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px;
      border: 1px solid rgb(224 255 224 / 45%);
      background: rgb(16 16 16 / 84%);
      font-size: 12px;
      line-height: 1.3;
    }
    .gamma-control {
      display: flex;
      align-items: center;
      gap: 6px;
      padding-left: 6px;
      border-left: 1px solid rgb(224 255 224 / 32%);
    }
    .gamma-control[hidden] {
      display: none;
    }
    .gamma-control input[type="range"] {
      width: 72px;
      accent-color: #e0ffe0;
      cursor: pointer;
    }
    .readout {
      display: flex;
      gap: 10px;
      padding: 4px 8px;
      border: 1px solid rgb(224 255 224 / 35%);
      background: rgb(16 16 16 / 80%);
      color: #e0ffe0;
      font-size: 12px;
      line-height: 1.3;
      pointer-events: none;
      user-select: none;
    }
    .toolbar {
      position: absolute;
      left: 12px;
      bottom: 12px;
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .group {
      display: flex;
      gap: 6px;
    }
    button {
      margin: 0;
      padding: 4px 9px;
      border: 1px solid #fff;
      background: rgb(16 16 16 / 84%);
      color: #e0ffe0;
      font-size: 12px;
      line-height: 1.3;
      cursor: pointer;
      box-shadow:
        0 0 3px rgb(255 255 255 / 45%),
        0 0 8px rgb(224 255 224 / 20%);
    }
    button[aria-pressed="true"] {
      background: rgb(224 255 224 / 22%);
      outline: 1px solid #e0ffe0;
      outline-offset: 2px;
    }
    button:focus-visible,
    input[type="range"]:focus-visible {
      outline: 1px solid #e0ffe0;
      outline-offset: 3px;
    }
  `;

  const root = document.createElement("div");
  root.className = "root";

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-label", "サポートベクターマシンの決定境界シミュレーション");

  const topBar = document.createElement("div");
  topBar.className = "top-bar";

  const kernelPanel = document.createElement("div");
  kernelPanel.className = "panel";
  kernelPanel.setAttribute("role", "group");
  kernelPanel.setAttribute("aria-label", "カーネル方式とパラメータ");

  const btnRbf = document.createElement("button");
  btnRbf.type = "button";
  btnRbf.textContent = "RBF";
  btnRbf.setAttribute("aria-pressed", "true");

  const btnLinear = document.createElement("button");
  btnLinear.type = "button";
  btnLinear.textContent = "線形";
  btnLinear.setAttribute("aria-pressed", "false");

  const gammaControl = document.createElement("label");
  gammaControl.className = "gamma-control";
  const gammaLabel = document.createElement("span");
  gammaLabel.textContent = "γ";
  const gammaRange = document.createElement("input");
  gammaRange.type = "range";
  gammaRange.min = "0.8";
  gammaRange.max = "6.0";
  gammaRange.step = "0.2";
  gammaRange.value = "2.6";
  gammaRange.setAttribute("aria-label", "RBF カーネルのガンマ値");
  const gammaValue = document.createElement("span");
  gammaValue.textContent = "2.6";
  gammaControl.append(gammaLabel, gammaRange, gammaValue);

  kernelPanel.append(btnRbf, btnLinear, gammaControl);

  const readout = document.createElement("div");
  readout.className = "readout";
  readout.setAttribute("aria-live", "off");
  const statA = document.createElement("span");
  const statB = document.createElement("span");
  const statSV = document.createElement("span");
  readout.append(statA, statB, statSV);

  topBar.append(kernelPanel, readout);

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";

  const classGroup = document.createElement("div");
  classGroup.className = "group";
  classGroup.setAttribute("role", "group");
  classGroup.setAttribute("aria-label", "追加する点のクラス");

  const btnPos = document.createElement("button");
  btnPos.type = "button";
  btnPos.textContent = "● +1";
  btnPos.setAttribute("aria-pressed", "true");

  const btnNeg = document.createElement("button");
  btnNeg.type = "button";
  btnNeg.textContent = "◇ -1";
  btnNeg.setAttribute("aria-pressed", "false");
  classGroup.append(btnPos, btnNeg);

  const actionGroup = document.createElement("div");
  actionGroup.className = "group";
  actionGroup.setAttribute("role", "group");
  actionGroup.setAttribute("aria-label", "学習操作");

  const btnTrain = document.createElement("button");
  btnTrain.type = "button";
  btnTrain.textContent = "停止";
  btnTrain.setAttribute("aria-pressed", "true");

  const btnReset = document.createElement("button");
  btnReset.type = "button";
  btnReset.textContent = "再配置";
  actionGroup.append(btnTrain, btnReset);

  toolbar.append(classGroup, actionGroup);
  root.append(canvas, topBar, toolbar);
  shadow.append(style, root);

  const ctx = canvas.getContext("2d");
  let width = Math.max(1, Math.floor(context.width));
  let height = Math.max(1, Math.floor(context.height));
  canvas.width = width;
  canvas.height = height;

  let expanded = Boolean(context.expanded);
  let visible = context.visible ?? true;
  let reducedMotion = Boolean(context.reducedMotion);
  let training = true;
  let activeClass = 1;
  let kernelType = "rbf";
  let gamma = 2.6;
  let patternIndex = 0;
  let rafId = 0;

  const C_REG = 8.0;
  const TOL = 0.002;
  const GRID_N = 56;

  let data = [];
  let alphas = [];
  let kernelMatrix = new Float64Array(0);
  let errors = new Float64Array(0);
  let w = [0, 0];
  let b = 0;
  let idleFrames = 0;
  let sweepCursor = 0;
  let fieldDirty = true;
  const fieldGrid = new Float32Array((GRID_N + 1) * (GRID_N + 1));

  function kernelEval(a, c) {
    if (kernelType === "linear") {
      return a[0] * c[0] + a[1] * c[1];
    }
    const dx = a[0] - c[0];
    const dy = a[1] - c[1];
    return Math.exp(-gamma * (dx * dx + dy * dy));
  }

  function rebuildKernelAndResetSolver() {
    const n = data.length;
    kernelMatrix = new Float64Array(n * n);
    for (let i = 0; i < n; i += 1) {
      for (let j = i; j < n; j += 1) {
        const k = kernelEval(data[i].x, data[j].x);
        kernelMatrix[i * n + j] = k;
        kernelMatrix[j * n + i] = k;
      }
    }
    alphas = new Array(n).fill(0);
    w = [0, 0];
    b = 0;
    errors = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      errors[i] = -data[i].y;
    }
    idleFrames = 0;
    sweepCursor = 0;
    fieldDirty = true;
  }

  function recomputeLinearW() {
    let wx = 0;
    let wy = 0;
    for (let i = 0; i < data.length; i += 1) {
      const coeff = alphas[i] * data[i].y;
      wx += coeff * data[i].x[0];
      wy += coeff * data[i].x[1];
    }
    w[0] = wx;
    w[1] = wy;
  }

  function decisionAtPoint(px, py) {
    if (kernelType === "linear") {
      return w[0] * px + w[1] * py + b;
    }
    let sum = b;
    for (let i = 0; i < data.length; i += 1) {
      const ai = alphas[i];
      if (ai <= 1e-6) continue;
      const dx = data[i].x[0] - px;
      const dy = data[i].x[1] - py;
      sum += ai * data[i].y * Math.exp(-gamma * (dx * dx + dy * dy));
    }
    return sum;
  }

  function seedDataset() {
    data = [];
    if (kernelType === "linear") {
      const angle = Math.random() * Math.PI * 2;
      const nx = Math.cos(angle);
      const ny = Math.sin(angle);
      const tx = -ny;
      const ty = nx;
      for (let i = 0; i < 24; i += 1) {
        const y = i < 12 ? 1 : -1;
        const alongNormal = y * (0.24 + Math.random() * 0.48);
        const alongTangent = (Math.random() - 0.5) * 1.15;
        const px = Math.max(-0.88, Math.min(0.88, nx * alongNormal + tx * alongTangent));
        const py = Math.max(-0.88, Math.min(0.88, ny * alongNormal + ty * alongTangent));
        data.push({ x: [px, py], y });
      }
    } else {
      const mode = patternIndex % 3;
      patternIndex += 1;
      if (mode === 0) {
        // 同心円（非線形分離）
        for (let i = 0; i < 12; i += 1) {
          const a = (i / 12) * Math.PI * 2 + Math.random() * 0.25;
          const r = 0.08 + Math.random() * 0.24;
          data.push({ x: [Math.cos(a) * r, Math.sin(a) * r], y: 1 });
        }
        for (let i = 0; i < 16; i += 1) {
          const a = (i / 16) * Math.PI * 2 + Math.random() * 0.22;
          const r = 0.56 + Math.random() * 0.22;
          data.push({ x: [Math.cos(a) * r, Math.sin(a) * r], y: -1 });
        }
      } else if (mode === 1) {
        // 二日月（非線形分離）
        const rot = Math.random() * Math.PI * 2;
        const cr = Math.cos(rot);
        const sr = Math.sin(rot);
        for (let i = 0; i < 14; i += 1) {
          const t = (i / 13) * Math.PI;
          const lx = Math.cos(t) * 0.48 - 0.16 + (Math.random() - 0.5) * 0.12;
          const ly = Math.sin(t) * 0.44 - 0.12 + (Math.random() - 0.5) * 0.12;
          data.push({ x: [lx * cr - ly * sr, lx * sr + ly * cr], y: 1 });
        }
        for (let i = 0; i < 14; i += 1) {
          const t = (i / 13) * Math.PI;
          const lx = -Math.cos(t) * 0.48 + 0.16 + (Math.random() - 0.5) * 0.12;
          const ly = -Math.sin(t) * 0.44 + 0.12 + (Math.random() - 0.5) * 0.12;
          data.push({ x: [lx * cr - ly * sr, lx * sr + ly * cr], y: -1 });
        }
      } else {
        // 4象限 XOR 配置
        const centers = [
          [-0.44, 0.44, 1],
          [0.44, -0.44, 1],
          [0.44, 0.44, -1],
          [-0.44, -0.44, -1],
        ];
        for (const [cx, cy, y] of centers) {
          for (let i = 0; i < 7; i += 1) {
            const px = Math.max(-0.88, Math.min(0.88, cx + (Math.random() - 0.5) * 0.34));
            const py = Math.max(-0.88, Math.min(0.88, cy + (Math.random() - 0.5) * 0.34));
            data.push({ x: [px, py], y });
          }
        }
      }
    }
    rebuildKernelAndResetSolver();
  }

  function takeStep(i, j) {
    if (i === j) return false;
    const n = data.length;
    const ai = alphas[i];
    const aj = alphas[j];
    const yi = data[i].y;
    const yj = data[j].y;
    const ei = errors[i];
    const ej = errors[j];

    let low;
    let high;
    if (yi !== yj) {
      low = Math.max(0, aj - ai);
      high = Math.min(C_REG, C_REG + aj - ai);
    } else {
      low = Math.max(0, ai + aj - C_REG);
      high = Math.min(C_REG, ai + aj);
    }
    if (low >= high - 1e-7) return false;

    const kii = kernelMatrix[i * n + i];
    const kjj = kernelMatrix[j * n + j];
    const kij = kernelMatrix[i * n + j];
    const eta = kii + kjj - 2 * kij;
    if (eta <= 1e-8) return false;

    const ajNew = Math.max(low, Math.min(high, aj + (yj * (ei - ej)) / eta));
    if (Math.abs(ajNew - aj) < 1e-5 * (ajNew + aj + 1e-5)) return false;

    const aiNew = ai + yi * yj * (aj - ajNew);
    const dAi = aiNew - ai;
    const dAj = ajNew - aj;

    const b1 = b - ei - yi * dAi * kii - yj * dAj * kij;
    const b2 = b - ej - yi * dAi * kij - yj * dAj * kjj;
    const oldB = b;

    if (aiNew > 1e-6 && aiNew < C_REG - 1e-6) {
      b = b1;
    } else if (ajNew > 1e-6 && ajNew < C_REG - 1e-6) {
      b = b2;
    } else {
      b = 0.5 * (b1 + b2);
    }

    const dB = b - oldB;
    alphas[i] = aiNew < 1e-7 ? 0 : (aiNew > C_REG - 1e-7 ? C_REG : aiNew);
    alphas[j] = ajNew < 1e-7 ? 0 : (ajNew > C_REG - 1e-7 ? C_REG : ajNew);

    for (let k = 0; k < n; k += 1) {
      errors[k] += yi * dAi * kernelMatrix[i * n + k] + yj * dAj * kernelMatrix[j * n + k] + dB;
    }

    if (kernelType === "linear") {
      recomputeLinearW();
    }
    fieldDirty = true;
    return true;
  }

  function examineExample(i) {
    const n = data.length;
    const yi = data[i].y;
    const ai = alphas[i];
    const ei = errors[i];
    const ri = ei * yi;

    if (!((ri < -TOL && ai < C_REG) || (ri > TOL && ai > 0))) {
      return false;
    }

    // 1. 非境界のサポートベクター候補から誤差差 |Ei - Ej| 最大の j を試す。
    let bestJ = -1;
    let maxDiff = -1;
    for (let k = 0; k < n; k += 1) {
      if (k === i || alphas[k] <= 0 || alphas[k] >= C_REG) continue;
      const diff = Math.abs(ei - errors[k]);
      if (diff > maxDiff) {
        maxDiff = diff;
        bestJ = k;
      }
    }
    if (bestJ >= 0 && takeStep(i, bestJ)) return true;

    // 2. 非境界の全候補をランダム開始位置から巡回する。
    const start1 = Math.floor(Math.random() * n);
    for (let offset = 0; offset < n; offset += 1) {
      const j = (start1 + offset) % n;
      if (j === i || alphas[j] <= 0 || alphas[j] >= C_REG) continue;
      if (takeStep(i, j)) return true;
    }

    // 3. 全データ点をランダム開始位置から巡回する。
    const start2 = Math.floor(Math.random() * n);
    for (let offset = 0; offset < n; offset += 1) {
      const j = (start2 + offset) % n;
      if (j === i) continue;
      if (takeStep(i, j)) return true;
    }

    return false;
  }

  function stepSMO(maxChecks) {
    const n = data.length;
    if (n < 2) return 0;
    let updates = 0;
    for (let c = 0; c < maxChecks; c += 1) {
      const i = sweepCursor % n;
      sweepCursor += 1;
      if (examineExample(i)) {
        updates += 1;
      }
    }
    return updates;
  }

  function plotBounds() {
    const padX = 36;
    const padTop = 54;
    const padBottom = 56;
    const size = Math.max(40, Math.min(width - padX * 2, height - padTop - padBottom));
    const cx = width * 0.5;
    const cy = padTop + (height - padTop - padBottom) * 0.5;
    return { cx, cy, half: size * 0.5 };
  }

  function toScreen(pt) {
    const { cx, cy, half } = plotBounds();
    return {
      x: cx + pt[0] * half,
      y: cy - pt[1] * half,
    };
  }

  function fromScreen(sx, sy) {
    const { cx, cy, half } = plotBounds();
    return [
      Math.max(-0.96, Math.min(0.96, (sx - cx) / half)),
      Math.max(-0.96, Math.min(0.96, (cy - sy) / half)),
    ];
  }

  function updateFieldGrid() {
    if (!fieldDirty) return;
    fieldDirty = false;
    const cols = GRID_N + 1;
    for (let gy = 0; gy <= GRID_N; gy += 1) {
      const ny = 1 - (gy / GRID_N) * 2;
      for (let gx = 0; gx <= GRID_N; gx += 1) {
        const nx = -1 + (gx / GRID_N) * 2;
        fieldGrid[gy * cols + gx] = decisionAtPoint(nx, ny);
      }
    }
  }

  function traceContour(level) {
    const cols = GRID_N + 1;
    const { cx, cy, half } = plotBounds();
    const x0 = cx - half;
    const y0 = cy - half;
    const cellW = (half * 2) / GRID_N;
    const cellH = (half * 2) / GRID_N;

    ctx.beginPath();
    for (let gy = 0; gy < GRID_N; gy += 1) {
      const row0 = gy * cols;
      const row1 = (gy + 1) * cols;
      const py0 = y0 + gy * cellH;
      const py1 = py0 + cellH;
      for (let gx = 0; gx < GRID_N; gx += 1) {
        const vTL = fieldGrid[row0 + gx] - level;
        const vTR = fieldGrid[row0 + gx + 1] - level;
        const vBR = fieldGrid[row1 + gx + 1] - level;
        const vBL = fieldGrid[row1 + gx] - level;

        const mask = (vTL > 0 ? 8 : 0) | (vTR > 0 ? 4 : 0) | (vBR > 0 ? 2 : 0) | (vBL > 0 ? 1 : 0);
        if (mask === 0 || mask === 15) continue;

        const px0 = x0 + gx * cellW;
        const px1 = px0 + cellW;

        const interp = (a, bVal) => {
          const denom = a - bVal;
          if (Math.abs(denom) < 1e-8) return 0.5;
          return Math.max(0, Math.min(1, a / denom));
        };

        const pts = [];
        if ((vTL > 0) !== (vTR > 0)) pts.push([px0 + interp(vTL, vTR) * cellW, py0]);
        if ((vTR > 0) !== (vBR > 0)) pts.push([px1, py0 + interp(vTR, vBR) * cellH]);
        if ((vBR > 0) !== (vBL > 0)) pts.push([px1 - interp(vBR, vBL) * cellW, py1]);
        if ((vBL > 0) !== (vTL > 0)) pts.push([px0, py1 - interp(vBL, vTL) * cellH]);

        if (pts.length === 2) {
          ctx.moveTo(pts[0][0], pts[0][1]);
          ctx.lineTo(pts[1][0], pts[1][1]);
        } else if (pts.length === 4) {
          ctx.moveTo(pts[0][0], pts[0][1]);
          ctx.lineTo(pts[1][0], pts[1][1]);
          ctx.moveTo(pts[2][0], pts[2][1]);
          ctx.lineTo(pts[3][0], pts[3][1]);
        }
      }
    }
    ctx.stroke();
  }

  function drawRbfField() {
    updateFieldGrid();
    const cols = GRID_N + 1;
    const { cx, cy, half } = plotBounds();
    const x0 = cx - half;
    const y0 = cy - half;
    const cellW = (half * 2) / GRID_N;
    const cellH = (half * 2) / GRID_N;

    // マージン帯 (-1 <= f <= 1) と +1 領域を控えめに塗り分ける。
    for (let gy = 0; gy < GRID_N; gy += 1) {
      const row = gy * cols;
      for (let gx = 0; gx < GRID_N; gx += 1) {
        const val = 0.25 * (
          fieldGrid[row + gx]
          + fieldGrid[row + gx + 1]
          + fieldGrid[row + cols + gx]
          + fieldGrid[row + cols + gx + 1]
        );
        if (Math.abs(val) < 1) {
          ctx.fillStyle = "rgb(224 255 224 / 8%)";
          ctx.fillRect(x0 + gx * cellW, y0 + gy * cellH, cellW + 0.6, cellH + 0.6);
        } else if (val > 1) {
          ctx.fillStyle = "rgb(224 255 224 / 3.5%)";
          ctx.fillRect(x0 + gx * cellW, y0 + gy * cellH, cellW + 0.6, cellH + 0.6);
        }
      }
    }

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "rgb(224 255 224 / 48%)";
    ctx.lineWidth = 1;
    traceContour(1);
    traceContour(-1);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.shadowColor = "rgb(224 255 224 / 80%)";
    ctx.shadowBlur = 8;
    traceContour(0);
    ctx.restore();
  }

  function drawLineForOffset(wx, wy, bias, targetOffset) {
    const normSq = wx * wx + wy * wy;
    if (normSq < 1e-6) return null;
    const norm = Math.sqrt(normSq);
    const px = (wx * (targetOffset - bias)) / normSq;
    const py = (wy * (targetOffset - bias)) / normSq;
    const tx = -wy / norm;
    const ty = wx / norm;
    const span = 2.6;
    const p0 = toScreen([px - tx * span, py - ty * span]);
    const p1 = toScreen([px + tx * span, py + ty * span]);
    return { p0, p1 };
  }

  function drawLinearField() {
    const norm = Math.hypot(w[0], w[1]);
    if (norm <= 1e-4) return;
    const { cx, cy, half } = plotBounds();
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - half, cy - half, half * 2, half * 2);
    ctx.clip();

    const plus = drawLineForOffset(w[0], w[1], b, 1);
    const minus = drawLineForOffset(w[0], w[1], b, -1);
    const center = drawLineForOffset(w[0], w[1], b, 0);

    if (plus && minus) {
      ctx.fillStyle = "rgb(224 255 224 / 8%)";
      ctx.beginPath();
      ctx.moveTo(plus.p0.x, plus.p0.y);
      ctx.lineTo(plus.p1.x, plus.p1.y);
      ctx.lineTo(minus.p1.x, minus.p1.y);
      ctx.lineTo(minus.p0.x, minus.p0.y);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = "rgb(224 255 224 / 48%)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plus.p0.x, plus.p0.y);
      ctx.lineTo(plus.p1.x, plus.p1.y);
      ctx.moveTo(minus.p0.x, minus.p0.y);
      ctx.lineTo(minus.p1.x, minus.p1.y);
      ctx.stroke();
      ctx.restore();
    }

    if (center) {
      ctx.save();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.6;
      ctx.shadowColor = "rgb(224 255 224 / 80%)";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(center.p0.x, center.p0.y);
      ctx.lineTo(center.p1.x, center.p1.y);
      ctx.stroke();
      ctx.restore();
    }

    const normSq = w[0] * w[0] + w[1] * w[1];
    const basePt = [(-w[0] * b) / normSq, (-w[1] * b) / normSq];
    const vecScale = 0.22 / norm;
    const tipPt = [basePt[0] + w[0] * vecScale, basePt[1] + w[1] * vecScale];
    const sBase = toScreen(basePt);
    const sTip = toScreen(tipPt);
    ctx.strokeStyle = "rgb(224 255 224 / 75%)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sBase.x, sBase.y);
    ctx.lineTo(sTip.x, sTip.y);
    ctx.stroke();

    ctx.restore();
  }

  function render() {
    ctx.fillStyle = "#101010";
    ctx.fillRect(0, 0, width, height);

    const { cx, cy, half } = plotBounds();
    ctx.strokeStyle = "rgb(224 255 224 / 16%)";
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.round(cx - half) + 0.5,
      Math.round(cy - half) + 0.5,
      Math.round(half * 2),
      Math.round(half * 2),
    );
    ctx.beginPath();
    ctx.moveTo(cx - half, Math.round(cy) + 0.5);
    ctx.lineTo(cx + half, Math.round(cy) + 0.5);
    ctx.moveTo(Math.round(cx) + 0.5, cy - half);
    ctx.lineTo(Math.round(cx) + 0.5, cy + half);
    ctx.stroke();

    if (kernelType === "rbf") {
      drawRbfField();
    } else {
      drawLinearField();
    }

    let alphaMax = 0.01;
    let svCount = 0;
    for (let i = 0; i < alphas.length; i += 1) {
      if (alphas[i] > alphaMax) alphaMax = alphas[i];
      if (alphas[i] > 0.02) svCount += 1;
    }

    for (let i = 0; i < data.length; i += 1) {
      const pt = toScreen(data[i].x);
      const weightRatio = alphas[i] / alphaMax;
      const alpha = (0.45 + 0.55 * weightRatio).toFixed(2);
      const isSV = alphas[i] > 0.02;

      if (data[i].y > 0) {
        ctx.fillStyle = `rgb(224 255 224 / ${alpha})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = `rgb(224 255 224 / ${alpha})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - 5.2);
        ctx.lineTo(pt.x + 5.2, pt.y);
        ctx.lineTo(pt.x, pt.y + 5.2);
        ctx.lineTo(pt.x - 5.2, pt.y);
        ctx.closePath();
        ctx.stroke();
      }

      if (isSV) {
        ctx.save();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1;
        ctx.shadowColor = "rgb(224 255 224 / 75%)";
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 9.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (kernelType === "linear") {
      statA.textContent = `w (${w[0].toFixed(2)}, ${w[1].toFixed(2)})`;
    } else {
      statA.textContent = `γ ${gamma.toFixed(1)}`;
    }
    statB.textContent = `b ${b.toFixed(2)}`;
    statSV.textContent = `SV ${svCount}`;
  }

  function frame() {
    rafId = 0;
    if (!visible || document.hidden) return;

    if (training && !reducedMotion) {
      const updates = stepSMO(4);
      if (updates === 0) {
        idleFrames += 1;
        if (!expanded && idleFrames > 180) {
          seedDataset();
        }
      } else {
        idleFrames = 0;
      }
    }

    render();

    if (!reducedMotion) {
      rafId = window.requestAnimationFrame(frame);
    }
  }

  function schedule() {
    if (rafId !== 0 || !visible || document.hidden) return;
    rafId = window.requestAnimationFrame(frame);
  }

  function setKernel(nextKernel) {
    if (kernelType === nextKernel) return;
    kernelType = nextKernel;
    btnRbf.setAttribute("aria-pressed", String(kernelType === "rbf"));
    btnLinear.setAttribute("aria-pressed", String(kernelType === "linear"));
    gammaControl.hidden = kernelType !== "rbf";
    seedDataset();
    if (reducedMotion) {
      stepSMO(400);
      render();
    }
  }

  function setClass(nextClass) {
    activeClass = nextClass;
    btnPos.setAttribute("aria-pressed", String(activeClass === 1));
    btnNeg.setAttribute("aria-pressed", String(activeClass === -1));
  }

  function onCanvasPointerDown(event) {
    if (!expanded || !event.isPrimary || event.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const sx = ((event.clientX - rect.left) / rect.width) * width;
    const sy = ((event.clientY - rect.top) / rect.height) * height;
    const coord = fromScreen(sx, sy);
    const label = event.shiftKey ? -activeClass : activeClass;
    data.push({ x: coord, y: label });
    rebuildKernelAndResetSolver();
    if (reducedMotion) {
      stepSMO(400);
      render();
    }
  }

  function onBtnRbf() {
    setKernel("rbf");
  }

  function onBtnLinear() {
    setKernel("linear");
  }

  function onGammaInput() {
    gamma = Number(gammaRange.value);
    gammaValue.textContent = gamma.toFixed(1);
    rebuildKernelAndResetSolver();
    if (reducedMotion) {
      stepSMO(400);
      render();
    }
  }

  function onBtnPos() {
    setClass(1);
  }

  function onBtnNeg() {
    setClass(-1);
  }

  function onBtnTrain() {
    training = !training;
    btnTrain.textContent = training ? "停止" : "再開";
    btnTrain.setAttribute("aria-pressed", String(training));
  }

  function onBtnReset() {
    seedDataset();
    if (reducedMotion) {
      stepSMO(400);
      render();
    }
  }

  function onVisibilityChange() {
    if (!document.hidden && visible) schedule();
  }

  canvas.addEventListener("pointerdown", onCanvasPointerDown);
  btnRbf.addEventListener("click", onBtnRbf);
  btnLinear.addEventListener("click", onBtnLinear);
  gammaRange.addEventListener("input", onGammaInput);
  btnPos.addEventListener("click", onBtnPos);
  btnNeg.addEventListener("click", onBtnNeg);
  btnTrain.addEventListener("click", onBtnTrain);
  btnReset.addEventListener("click", onBtnReset);
  document.addEventListener("visibilitychange", onVisibilityChange);

  seedDataset();
  if (reducedMotion) {
    stepSMO(400);
    render();
  } else {
    stepSMO(20);
    render();
    schedule();
  }

  return {
    setExpanded(nextExpanded) {
      expanded = Boolean(nextExpanded);
      if (expanded) idleFrames = 0;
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
        stepSMO(400);
        render();
      } else {
        schedule();
      }
    },
    resize(nextWidth, nextHeight) {
      width = Math.max(1, Math.floor(nextWidth));
      height = Math.max(1, Math.floor(nextHeight));
      canvas.width = width;
      canvas.height = height;
      render();
    },
    unmount() {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      canvas.removeEventListener("pointerdown", onCanvasPointerDown);
      btnRbf.removeEventListener("click", onBtnRbf);
      btnLinear.removeEventListener("click", onBtnLinear);
      gammaRange.removeEventListener("input", onGammaInput);
      btnPos.removeEventListener("click", onBtnPos);
      btnNeg.removeEventListener("click", onBtnNeg);
      btnTrain.removeEventListener("click", onBtnTrain);
      btnReset.removeEventListener("click", onBtnReset);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      shadow.replaceChildren();
    },
  };
}
