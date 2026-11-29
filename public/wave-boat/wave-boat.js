"use strict";

const canvas = document.querySelector("#wave-boat-canvas");
const ctx = canvas.getContext("2d");
const btnWave = document.querySelector("#btn-wave");
const btnCollapse = document.querySelector("#btn-collapse");
const btnReset = document.querySelector("#btn-reset");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const GRID_W = 29;
const GRID_H = 29;
const CELL_INTERVAL = 32;
const DT = 0.24;
const GRAVITY = 2.2;
const FLOAT_FORCE = 5.2;
const K_MEMBRANE = 0.22;
const THROTTLE_ACCEL = 0.28;
const THROTTLE_MAX = 5;
const THROTTLE_MIN = -2;
const BOAT_MASS = 4;
const RUDDER_MAX = 0.62; // 約 35 度

const BOAT_POLYGONS = [
  [{ x: 36, y: 0, z: 10 }, { x: 20, y: 15, z: 10 }, { x: -20, y: 15, z: 10 }, { x: -20, y: -15, z: 10 }, { x: 20, y: -15, z: 10 }],
  [{ x: 36, y: 0, z: 10 }, { x: 20, y: 0, z: -6 }, { x: 20, y: 15, z: 10 }],
  [{ x: 36, y: 0, z: 10 }, { x: 20, y: -15, z: 10 }, { x: 20, y: 0, z: -6 }],
  [{ x: 20, y: 15, z: 10 }, { x: 20, y: 0, z: -6 }, { x: -20, y: 0, z: -6 }, { x: -20, y: 15, z: 10 }],
  [{ x: 20, y: -15, z: 10 }, { x: -20, y: -15, z: 10 }, { x: -20, y: 0, z: -6 }, { x: 20, y: 0, z: -6 }],
  [{ x: -20, y: 15, z: 10 }, { x: -20, y: 0, z: -6 }, { x: -20, y: -15, z: 10 }],
];

let brane = new Float32Array(GRID_W * GRID_H);
let braneNext = new Float32Array(GRID_W * GRID_H);
let braneVel = new Float32Array(GRID_W * GRID_H);

let viewScale = 0.62;
const fieldBasis = {
  X: { x: 1, y: 0, z: 0 },
  Y: { x: 0, y: 1, z: 0 },
  Z: { x: 0, y: 0, z: 1 },
};
const viewOffset = {
  x: (GRID_W - 1) * CELL_INTERVAL * 0.5,
  y: (GRID_H - 1) * CELL_INTERVAL * 0.5,
  z: 0,
};
const displayOffset = { x: 340, y: 300 };

let objects = [];
let boat = null;
let collapsed = false;
let visible = true;
let rafId = 0;
let tick = 0;
let dragPointerId = null;
let prevX = 0;
let prevY = 0;
let userSteering = false;
const steerKeys = { left: false, right: false };

function norm3(v) {
  return Math.hypot(v.x, v.y, v.z);
}

function dot3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function normalize3(v) {
  const len = norm3(v);
  if (len > 1e-4) {
    v.x /= len;
    v.y /= len;
    v.z /= len;
  }
  return v;
}

function rotateAxis(v, rx, ry) {
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x1 = v.x * cx - v.z * sx;
  const z1 = v.z * cx + v.x * sx;
  const y2 = v.y * cy - z1 * sy;
  const z2 = z1 * cy + v.y * sy;
  return { x: x1, y: y2, z: z2 };
}

function rotateBasis(rx, ry) {
  fieldBasis.X = normalize3(rotateAxis(fieldBasis.X, rx, ry));
  fieldBasis.Y = normalize3(rotateAxis(fieldBasis.Y, rx, ry));
  fieldBasis.Z = normalize3(rotateAxis(fieldBasis.Z, rx, ry));

  const xy = dot3(fieldBasis.X, fieldBasis.Y);
  fieldBasis.Y.x -= xy * fieldBasis.X.x;
  fieldBasis.Y.y -= xy * fieldBasis.X.y;
  fieldBasis.Y.z -= xy * fieldBasis.X.z;
  normalize3(fieldBasis.Y);

  const xz = dot3(fieldBasis.X, fieldBasis.Z);
  fieldBasis.Z.x -= xz * fieldBasis.X.x;
  fieldBasis.Z.y -= xz * fieldBasis.X.y;
  fieldBasis.Z.z -= xz * fieldBasis.X.z;
  const yz = dot3(fieldBasis.Y, fieldBasis.Z);
  fieldBasis.Z.x -= yz * fieldBasis.Y.x;
  fieldBasis.Z.y -= yz * fieldBasis.Y.y;
  fieldBasis.Z.z -= yz * fieldBasis.Y.z;
  normalize3(fieldBasis.Z);
}

function rotateBasisOnZ(yaw, pitch) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const sign = fieldBasis.Z.y < 0 ? 1 : -1;
  const oldX = { ...fieldBasis.X };
  const oldY = { ...fieldBasis.Y };
  fieldBasis.X = normalize3({
    x: oldX.x * cos + sign * oldY.x * sin,
    y: oldX.y * cos + sign * oldY.y * sin,
    z: oldX.z * cos + sign * oldY.z * sin,
  });
  fieldBasis.Y = normalize3({
    x: oldY.x * cos - sign * oldX.x * sin,
    y: oldY.y * cos - sign * oldX.y * sin,
    z: oldY.z * cos - sign * oldX.z * sin,
  });
  rotateBasis(0, pitch);
}

function rotateEuler(v, euler) {
  const cy = Math.cos(euler.yaw);
  const sy = Math.sin(euler.yaw);
  const cp = Math.cos(euler.pitch);
  const sp = Math.sin(euler.pitch);
  const cr = Math.cos(euler.roll);
  const sr = Math.sin(euler.roll);

  const x1 = v.x * cy - v.y * sy;
  const y1 = v.y * cy + v.x * sy;
  const z1 = v.z;

  const x2 = x1 * cp + z1 * sp;
  const y2 = y1;
  const z2 = z1 * cp - x1 * sp;

  return {
    x: x2,
    y: y2 * cr - z2 * sr,
    z: z2 * cr + y2 * sr,
  };
}

function faceNormal(poly) {
  if (poly.length < 3) return { x: 0, y: 0, z: 0 };
  const a = {
    x: poly[2].x - poly[1].x,
    y: poly[2].y - poly[1].y,
    z: poly[2].z - poly[1].z,
  };
  const b = {
    x: poly[0].x - poly[1].x,
    y: poly[0].y - poly[1].y,
    z: poly[0].z - poly[1].z,
  };
  return normalize3({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  });
}

function makeBody(polygons, position, euler, velocity, angularVel, mass, isBoat = false) {
  const origin = polygons.map((poly) => poly.map((pt) => ({ ...pt })));
  const current = polygons.map((poly) => poly.map((pt) => ({ ...pt })));
  const normals = current.map((poly) => faceNormal(poly));
  return {
    position: { ...position },
    euler: { ...euler },
    velocity: { ...velocity },
    angularVel: { ...angularVel },
    origin,
    current,
    normals,
    mass,
    throttle: 0,
    rudder: 0,
    isBoat,
  };
}

function updateBodyGeometry(body) {
  for (let i = 0; i < body.origin.length; i += 1) {
    for (let j = 0; j < body.origin[i].length; j += 1) {
      body.current[i][j] = rotateEuler(body.origin[i][j], body.euler);
    }
    body.normals[i] = faceNormal(body.current[i]);
  }
}

function spawnBoat() {
  const center = {
    x: (GRID_W - 1) * CELL_INTERVAL * 0.5,
    y: (GRID_H - 1) * CELL_INTERVAL * 0.5,
    z: 18,
  };
  boat = makeBody(
    BOAT_POLYGONS,
    center,
    { roll: 0, pitch: 0, yaw: 0.4 },
    { x: 0, y: 0, z: 0 },
    { roll: 0, pitch: 0, yaw: 0 },
    BOAT_MASS,
    true,
  );
  boat.throttle = 1;
  updateBodyGeometry(boat);
  objects = [boat];
  collapsed = false;
  userSteering = false;
  steerKeys.left = false;
  steerKeys.right = false;
  btnCollapse.disabled = false;
}

function collapseBoat() {
  if (!boat || collapsed) return;
  const src = boat;
  const pieces = [];
  for (let i = 0; i < src.origin.length; i += 1) {
    const poly = src.origin[i];
    for (let j = 0; j < poly.length; j += 1) {
      const a = poly[j];
      const b = poly[(j + 1) % poly.length];
      const len = norm3({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z });
      const stick = makeBody(
        [[{ x: -len * 0.5, y: 0, z: 0 }, { x: len * 0.5, y: 0, z: 0 }]],
        src.position,
        src.euler,
        {
          x: (Math.random() - 0.5) * 65,
          y: (Math.random() - 0.5) * 65,
          z: 20 + Math.random() * 55,
        },
        {
          roll: (Math.random() - 0.5) * 2.4,
          pitch: (Math.random() - 0.5) * 2.4,
          yaw: (Math.random() - 0.5) * 2.4,
        },
        Math.max(0.4, src.mass / src.origin.length),
        false,
      );
      updateBodyGeometry(stick);
      pieces.push(stick);
    }
  }
  objects = pieces;
  boat = null;
  collapsed = true;
  btnCollapse.disabled = true;
}

function braneAt(x, y) {
  if (x < 0 || x >= GRID_W || y < 0 || y >= GRID_H) return 0;
  return brane[y * GRID_W + x];
}

function addRaindrop(gx, gy, power) {
  if (gx <= 0 || gx >= GRID_W - 1 || gy <= 0 || gy >= GRID_H - 1) return;
  brane[gy * GRID_W + gx] += power;
}

function triggerWavePulse() {
  const cx = Math.floor(GRID_W * (0.25 + Math.random() * 0.5));
  const cy = Math.floor(GRID_H * (0.25 + Math.random() * 0.5));
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const falloff = dx === 0 && dy === 0 ? 1 : 0.45;
      addRaindrop(cx + dx, cy + dy, 95 * falloff);
    }
  }
  if (reducedMotion.matches) {
    stepPhysics();
    draw();
  }
}

function clampAsin(v) {
  if (v <= -1) return -Math.PI * 0.25;
  if (v >= 1) return Math.PI * 0.25;
  return Math.asin(v);
}

function stepMembrane() {
  tick += 1;
  if (tick % 14 === 0) {
    const gx = 2 + Math.floor(Math.random() * (GRID_W - 4));
    const gy = 2 + Math.floor(Math.random() * (GRID_H - 4));
    addRaindrop(gx, gy, 42 + Math.random() * 58);
  }

  for (let y = 0; y < GRID_H; y += 1) {
    for (let x = 0; x < GRID_W; x += 1) {
      const idx = y * GRID_W + x;
      const center = brane[idx];
      const accel = K_MEMBRANE * (
        braneAt(x, y - 1) + braneAt(x, y + 1) + braneAt(x - 1, y) + braneAt(x + 1, y) - center * 4
      );
      braneVel[idx] = (braneVel[idx] + accel * DT) * 0.982;
      braneNext[idx] = center + braneVel[idx] * DT;
    }
  }
  const swap = brane;
  brane = braneNext;
  braneNext = swap;
}

function updateBoatRudder() {
  if (!boat) return;
  const maxX = (GRID_W - 1) * CELL_INTERVAL;
  const maxY = (GRID_H - 1) * CELL_INTERVAL;
  const centerX = maxX * 0.5;
  const centerY = maxY * 0.5;

  let targetRudder = 0;
  if (userSteering) {
    if (steerKeys.left && !steerKeys.right) targetRudder = RUDDER_MAX;
    else if (steerKeys.right && !steerKeys.left) targetRudder = -RUDDER_MAX;
    else targetRudder = 0;
  } else {
    const dx = centerX - boat.position.x;
    const dy = centerY - boat.position.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxX * 0.24) {
      const desiredYaw = Math.atan2(dy, dx);
      let diff = desiredYaw - boat.euler.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      targetRudder = Math.max(-RUDDER_MAX * 0.75, Math.min(RUDDER_MAX * 0.75, diff * 0.8));
    } else {
      targetRudder = RUDDER_MAX * 0.22;
    }
  }

  // 舵角を滑らかに追従させ、キーを離すと自然に中央へ戻る。
  const rate = targetRudder === 0 ? 0.14 : 0.18;
  boat.rudder += (targetRudder - boat.rudder) * rate;
  if (Math.abs(boat.rudder) < 0.002) boat.rudder = 0;
}

function stepBodies() {
  const maxX = (GRID_W - 1) * CELL_INTERVAL;
  const maxY = (GRID_H - 1) * CELL_INTERVAL;

  updateBoatRudder();

  for (const body of objects) {
    const xAxis = rotateEuler({ x: 1, y: 0, z: 0 }, body.euler);
    const yAxis = rotateEuler({ x: 0, y: 1, z: 0 }, body.euler);
    const zAxis = rotateEuler({ x: 0, y: 0, z: 1 }, body.euler);

    const gx = Math.floor(body.position.x / CELL_INTERVAL);
    const gy = Math.floor(body.position.y / CELL_INTERVAL);
    let damping = 0.05;
    let yawDamping = 0.12;

    body.velocity.z -= GRAVITY * DT;

    const surface = braneAt(gx, gy);
    if (body.position.z < surface) {
      const submerge = Math.min(1, ((surface - body.position.z) / 10) ** 2);
      body.velocity.z += submerge * FLOAT_FORCE * DT;
      body.velocity.x += body.throttle * THROTTLE_ACCEL * xAxis.x;
      body.velocity.y += body.throttle * THROTTLE_ACCEL * xAxis.y;
      body.velocity.z += body.throttle * THROTTLE_ACCEL * xAxis.z;
      damping = 0.09;

      if (body.isBoat) {
        // 船体の前後速度と横滑り速度を分解し、キールの横抵抗と舵の流体モーメントを計算する。
        const forwardSpeed = body.velocity.x * xAxis.x + body.velocity.y * xAxis.y;
        const lateralSpeed = body.velocity.x * yAxis.x + body.velocity.y * yAxis.y;

        // 横方向の滑り抵抗（キール効果）で旋回時に弧を描いて進む。
        const keelDrag = 0.58;
        body.velocity.x -= yAxis.x * lateralSpeed * keelDrag * DT;
        body.velocity.y -= yAxis.y * lateralSpeed * keelDrag * DT;

        // 舵は水流（前進・後退速度＋プロペラ後流）に比例して旋回モーメントを生む。
        // 停止かつスロットル 0 のときは水流がないためコマのように回らない。
        const propWash = body.throttle * 0.9;
        const effectiveFlow = forwardSpeed + propWash;
        const rudderTorque = effectiveFlow * Math.sin(body.rudder) * 0.032;
        body.angularVel.yaw += rudderTorque * DT;

        // 旋回時のわずかなバンク（横傾き）を加える。
        body.angularVel.roll -= rudderTorque * 0.22 * DT;

        // 船体の水中回転抵抗で最大旋回角速度を自然に制限する。
        yawDamping = 0.95 + Math.abs(forwardSpeed) * 0.08;
      }

      const xDiff = braneAt(gx + 1, gy) - surface;
      const yDiff = braneAt(gx, gy + 1) - surface;

      body.angularVel.roll += (
        Math.atan2(zAxis.z * (xDiff * yAxis.x + yDiff * yAxis.y - yAxis.z * CELL_INTERVAL), CELL_INTERVAL)
        / (body.mass * 38)
        - 0.22 * Math.sin(body.euler.roll) * Math.cos(clampAsin(xAxis.z))
      );
      body.angularVel.pitch += (
        -Math.atan2(zAxis.z * (xDiff * xAxis.x + yDiff * xAxis.y - xAxis.z * CELL_INTERVAL), CELL_INTERVAL)
        / (body.mass * 38)
        - 0.22 * Math.sin(body.euler.pitch) * Math.cos(clampAsin(yAxis.z))
      );
      body.angularVel.yaw += (
        Math.atan2(yAxis.z * (xDiff * xAxis.x + yDiff * xAxis.y - xAxis.z * CELL_INTERVAL), CELL_INTERVAL)
        / (body.mass * 48)
      );

      if (gx > 0 && gx < GRID_W - 1 && gy > 0 && gy < GRID_H - 1) {
        brane[gy * GRID_W + gx] -= body.mass * 0.28;
      }
    }

    body.position.x += body.velocity.x * DT;
    body.position.y += body.velocity.y * DT;
    body.position.z += body.velocity.z * DT;

    const margin = CELL_INTERVAL * 1.4;
    if (body.position.x < margin) {
      body.position.x = margin;
      body.velocity.x = Math.abs(body.velocity.x) * 0.5;
    } else if (body.position.x > maxX - margin) {
      body.position.x = maxX - margin;
      body.velocity.x = -Math.abs(body.velocity.x) * 0.5;
    }
    if (body.position.y < margin) {
      body.position.y = margin;
      body.velocity.y = Math.abs(body.velocity.y) * 0.5;
    } else if (body.position.y > maxY - margin) {
      body.position.y = maxY - margin;
      body.velocity.y = -Math.abs(body.velocity.y) * 0.5;
    }

    body.velocity.x -= body.velocity.x * damping * DT;
    body.velocity.y -= body.velocity.y * damping * DT;
    body.velocity.z -= body.velocity.z * damping * DT;

    body.euler.roll += body.angularVel.roll * DT;
    body.euler.pitch += body.angularVel.pitch * DT;
    body.euler.yaw += body.angularVel.yaw * DT;

    body.angularVel.roll -= body.angularVel.roll * 0.24 * DT;
    body.angularVel.pitch -= body.angularVel.pitch * 0.24 * DT;
    body.angularVel.yaw -= body.angularVel.yaw * yawDamping * DT;

    updateBodyGeometry(body);
  }
}

function stepPhysics() {
  stepMembrane();
  stepBodies();
}

function project(x, y, z) {
  const dx = x - viewOffset.x;
  const dy = y - viewOffset.y;
  const dz = z - viewOffset.z;
  return {
    x: viewScale * (dx * fieldBasis.X.x + dy * fieldBasis.Y.x + dz * fieldBasis.Z.x) + displayOffset.x,
    y: viewScale * (dx * fieldBasis.X.y + dy * fieldBasis.Y.y + dz * fieldBasis.Z.y) + displayOffset.y,
  };
}

function drawMembrane() {
  ctx.lineWidth = 1;
  for (let y = 0; y < GRID_H; y += 1) {
    for (let x = 1; x < GRID_W; x += 1) {
      const h0 = braneAt(x - 1, y);
      const h1 = braneAt(x, y);
      const amp = Math.min(1, Math.max(Math.abs(h0), Math.abs(h1)) / 24);
      const alpha = (0.16 + amp * 0.68).toFixed(2);
      ctx.strokeStyle = `rgb(224 255 224 / ${alpha})`;
      const p0 = project((x - 1) * CELL_INTERVAL, y * CELL_INTERVAL, h0);
      const p1 = project(x * CELL_INTERVAL, y * CELL_INTERVAL, h1);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
  }
  for (let x = 0; x < GRID_W; x += 1) {
    for (let y = 1; y < GRID_H; y += 1) {
      const h0 = braneAt(x, y - 1);
      const h1 = braneAt(x, y);
      const amp = Math.min(1, Math.max(Math.abs(h0), Math.abs(h1)) / 24);
      const alpha = (0.16 + amp * 0.68).toFixed(2);
      ctx.strokeStyle = `rgb(224 255 224 / ${alpha})`;
      const p0 = project(x * CELL_INTERVAL, (y - 1) * CELL_INTERVAL, h0);
      const p1 = project(x * CELL_INTERVAL, y * CELL_INTERVAL, h1);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
  }
}

function drawBoatRudder(body) {
  const len = 14;
  // 船尾（x = -20）から舵角ぶん振れた舵板を3D空間に描く。
  const cos = Math.cos(-body.rudder);
  const sin = Math.sin(-body.rudder);
  const localPts = [
    { x: -20, y: 0, z: 6 },
    { x: -20 - len * cos, y: -len * sin, z: 6 },
    { x: -20 - len * cos, y: -len * sin, z: -7 },
    { x: -20, y: 0, z: -7 },
  ];
  ctx.beginPath();
  for (let i = 0; i <= localPts.length; i += 1) {
    const rot = rotateEuler(localPts[i % localPts.length], body.euler);
    const p = project(
      rot.x + body.position.x,
      rot.y + body.position.y,
      rot.z + body.position.z,
    );
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
}

function drawBodies() {
  ctx.lineWidth = 1.4;
  ctx.shadowColor = "rgb(224 255 224 / 70%)";
  ctx.shadowBlur = 6;
  ctx.strokeStyle = "#ffffff";

  for (const body of objects) {
    for (let i = 0; i < body.current.length; i += 1) {
      const poly = body.current[i];
      if (body.current.length > 1) {
        const n = body.normals[i];
        const facing = n.x * fieldBasis.X.z + n.y * fieldBasis.Y.z + n.z * fieldBasis.Z.z;
        if (facing > 0) continue;
      }
      ctx.beginPath();
      const first = project(
        poly[0].x + body.position.x,
        poly[0].y + body.position.y,
        poly[0].z + body.position.z,
      );
      ctx.moveTo(first.x, first.y);
      for (let j = 1; j <= poly.length; j += 1) {
        const pt = poly[j % poly.length];
        const p = project(
          pt.x + body.position.x,
          pt.y + body.position.y,
          pt.z + body.position.z,
        );
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    if (body.isBoat) {
      drawBoatRudder(body);
    }
  }

  ctx.shadowBlur = 0;
  ctx.lineWidth = 1;
}

function drawAxes() {
  const ox = 34;
  const oy = 34;
  const len = 22;
  const axes = [
    { vec: fieldBasis.X, alpha: 0.9 },
    { vec: fieldBasis.Y, alpha: 0.65 },
    { vec: fieldBasis.Z, alpha: 0.45 },
  ];
  ctx.lineWidth = 1.2;
  for (const axis of axes) {
    ctx.strokeStyle = `rgb(224 255 224 / ${axis.alpha})`;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + len * axis.vec.x, oy + len * axis.vec.y);
    ctx.stroke();
  }
  ctx.lineWidth = 1;
}

function drawGauges() {
  if (!boat) return;
  // スロットルゲージ
  const gx = 74;
  const gy = 14;
  const step = 6;
  const total = THROTTLE_MAX - THROTTLE_MIN + 1;

  ctx.strokeStyle = "rgb(224 255 224 / 65%)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(gx, gy);
  ctx.lineTo(gx, gy + step * (total - 1));
  for (let i = 0; i < total; i += 1) {
    const y = gy + step * i;
    const isZero = THROTTLE_MAX - i === 0;
    ctx.moveTo(gx, y);
    ctx.lineTo(gx + (isZero ? 10 : 5), y);
  }
  ctx.stroke();

  const markerY = gy + step * (THROTTLE_MAX - boat.throttle);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(gx + 12, markerY);
  ctx.lineTo(gx + 28, markerY);
  ctx.stroke();

  // 舵角インジケーター（横バー）
  const rx = 122;
  const ry = 28;
  const rHalf = 22;
  ctx.strokeStyle = "rgb(224 255 224 / 60%)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(rx - rHalf, ry);
  ctx.lineTo(rx + rHalf, ry);
  ctx.moveTo(rx, ry - 5);
  ctx.lineTo(rx, ry + 5);
  ctx.stroke();

  const rudderPos = rx - (boat.rudder / RUDDER_MAX) * rHalf;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rudderPos, ry - 7);
  ctx.lineTo(rudderPos, ry + 7);
  ctx.stroke();
  ctx.lineWidth = 1;
}

function draw() {
  ctx.fillStyle = "#101010";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawMembrane();
  drawBodies();
  drawAxes();
  drawGauges();
}

function resize() {
  const width = Math.max(1, Math.floor(window.innerWidth));
  const height = Math.max(1, Math.floor(window.innerHeight));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    displayOffset.x = width * 0.5;
    displayOffset.y = height * 0.52;
  }
}

function frame() {
  rafId = 0;
  if (!visible || document.hidden) return;
  if (!reducedMotion.matches) {
    stepPhysics();
  }
  draw();
  if (!reducedMotion.matches) {
    rafId = window.requestAnimationFrame(frame);
  }
}

function schedule() {
  if (rafId !== 0 || !visible || document.hidden) return;
  rafId = window.requestAnimationFrame(frame);
}

canvas.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  canvas.focus({ preventScroll: true });
  dragPointerId = event.pointerId;
  prevX = event.clientX;
  prevY = event.clientY;
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener("pointermove", (event) => {
  if (dragPointerId !== event.pointerId) return;
  const dx = event.clientX - prevX;
  const dy = event.clientY - prevY;
  prevX = event.clientX;
  prevY = event.clientY;
  rotateBasisOnZ((dx * Math.PI * 2) / 900, (dy * Math.PI * 2) / 900);
  if (reducedMotion.matches) draw();
});

for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  canvas.addEventListener(type, (event) => {
    if (dragPointerId === event.pointerId) dragPointerId = null;
  });
}

canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const factor = event.deltaY < 0 ? 1.08 : 1 / 1.08;
  viewScale = Math.max(0.28, Math.min(1.6, viewScale * factor));
  if (reducedMotion.matches) draw();
}, { passive: false });

btnWave.addEventListener("click", triggerWavePulse);
btnCollapse.addEventListener("click", () => {
  collapseBoat();
  if (reducedMotion.matches) draw();
});
btnReset.addEventListener("click", () => {
  brane.fill(0);
  braneVel.fill(0);
  spawnBoat();
  triggerWavePulse();
  draw();
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && window.parent !== window) {
    window.parent.postMessage({ type: "portal:escape" }, window.location.origin);
    return;
  }
  if (!boat) return;
  if (event.key === "ArrowUp" || event.key === "w" || event.key === "W") {
    event.preventDefault();
    userSteering = true;
    if (!event.repeat) boat.throttle = Math.min(THROTTLE_MAX, boat.throttle + 1);
  } else if (event.key === "ArrowDown" || event.key === "s" || event.key === "S") {
    event.preventDefault();
    userSteering = true;
    if (!event.repeat) boat.throttle = Math.max(THROTTLE_MIN, boat.throttle - 1);
  } else if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
    event.preventDefault();
    userSteering = true;
    steerKeys.left = true;
  } else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
    event.preventDefault();
    userSteering = true;
    steerKeys.right = true;
  }
});

window.addEventListener("keyup", (event) => {
  if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
    steerKeys.left = false;
  } else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
    steerKeys.right = false;
  }
});

window.addEventListener("blur", () => {
  steerKeys.left = false;
  steerKeys.right = false;
});

window.addEventListener("resize", () => {
  resize();
  draw();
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

reducedMotion.addEventListener("change", () => {
  if (reducedMotion.matches) draw();
  else schedule();
});

resize();
rotateBasis(0.45, (Math.PI * 118) / 180);
spawnBoat();
triggerWavePulse();
for (let i = 0; i < 18; i += 1) stepPhysics();
draw();
schedule();
