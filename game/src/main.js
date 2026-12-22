// Lantern Bay GP — an original sunset-harbour kart racer.
// Eight karts, three laps, item orbs (turbo pepper / bubble shield / ink
// splat), boost pads, drift-charged boosts and a minimap, rendered as a
// pseudo-3D road with every sprite drawn in code (see sprites.js).
// Controls: arrows/WASD drive, SHIFT drifts, SPACE uses an item, mouse
// move steers and click uses an item, P pauses, M mutes, R restarts.

import {
  SEG_LEN, ROAD_W, DRAW_DIST, CAM_H, CAM_DEPTH, PLAYER_Z, MAX_SPEED,
  TOTAL_LAPS, buildTrack, makeRng, clamp, lerp,
} from './track.js';
import { makeKartSprite, makeScenery, SCENERY_W, shade } from './sprites.js';
import { Sound } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280, H = 720;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const RIVALS = [
  { name: 'MIO', body: '#ff5d73', trim: '#ffe9b8', skill: 0.972 },
  { name: 'PICO', body: '#ffb84d', trim: '#7a2e0e', skill: 0.958 },
  { name: 'SABLE', body: '#7c5cff', trim: '#d9d2ff', skill: 0.944 },
  { name: 'JUNO', body: '#2ec4b6', trim: '#07332e', skill: 0.93 },
  { name: 'ORCA', body: '#3a86ff', trim: '#eaf6ff', skill: 0.915 },
  { name: 'FABLE', body: '#ff8fab', trim: '#5c1031', skill: 0.9 },
  { name: 'NIXIE', body: '#90e06a', trim: '#1d4a12', skill: 0.885 },
];
const PLAYER_LOOK = { name: 'YOU', body: '#ffd166', trim: '#c92a4b' };
const ITEMS = {
  boost: { label: 'TURBO PEPPER', color: '#ff5a3c' },
  shield: { label: 'BUBBLE SHIELD', color: '#59c2ff' },
  ink: { label: 'INK SPLAT', color: '#8b5cf6' },
};

const sound = new Sound();
const scenery = makeScenery();

let track, karts, player, rng;
let state = 'title';            // title | countdown | race | finished
let paused = false;
let raceTime = 0, countT = 0, lastBeep = 9;
let skyOffset = 0, hillOffset = 0, shake = 0, inkScreenT = 0;
let message = '', messageT = 0, subMessage = '';
let particles = [];
let finishOrder = [];
let shotMode = false;
let titleBanner = false;

function makeKart(def, index, isPlayer) {
  return {
    ...def, index, isPlayer,
    sprite: makeKartSprite(def.body, def.trim, index + 1),
    dist: 0, x: 0, speed: 0, steerVis: 0,
    lap: 1, lapStart: 0, bestLap: null, lastLap: null,
    item: null, itemDelay: 0, boostT: 0, shieldT: 0, inkT: 0,
    driftCharge: 0, drifting: false, finished: false, finishTime: null,
    bumpCd: 0, wobble: rng() * Math.PI * 2, aiOffset: (rng() - 0.5) * 0.5,
  };
}

function reset(seed = 1) {
  rng = makeRng(seed * 104729 + 7);
  track = buildTrack(seed);
  karts = [makeKart(PLAYER_LOOK, 0, true)];
  RIVALS.forEach((def, i) => karts.push(makeKart(def, i + 1, false)));
  player = karts[0];
  // Starting grid: two abreast behind the line, player at the back (8th)
  // so the race is a charge through the field.
  const order = [...karts.slice(1), player];
  order.forEach((kart, slot) => {
    const row = Math.floor(slot / 2);
    kart.dist = -380 - row * 640 - (kart.isPlayer ? 70 : 0);
    kart.x = slot % 2 === 0 ? -0.42 : 0.42;
    kart.speed = 0;
  });
  state = 'title'; paused = false;
  raceTime = 0; countT = 0; lastBeep = 9;
  skyOffset = 0; hillOffset = 0; shake = 0; inkScreenT = 0;
  message = ''; messageT = 0; subMessage = '';
  particles = []; finishOrder = []; titleBanner = false;
  announce('Lantern Bay GP. Press Enter to race.');
}

function announce(text) { if (statusEl) statusEl.textContent = text; }
function say(text, sub = '', secs = 2.2) { message = text; subMessage = sub; messageT = secs; }

function startCountdown() {
  state = 'countdown'; countT = 3.6; lastBeep = 9;
  sound.ensure();
  announce('Countdown. Three, two, one, go.');
}

function positionOf(kart) {
  let pos = 1;
  for (const other of karts) if (other !== kart && other.dist > kart.dist) pos++;
  return pos;
}
function standings() { return [...karts].sort((a, b) => b.dist - a.dist); }
function ordinal(n) { return n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th'); }

function rollItem(kart) {
  const pos = positionOf(kart);
  const r = rng();
  if (pos <= 2) return r < 0.45 ? 'shield' : r < 0.8 ? 'ink' : 'boost';
  if (pos >= 6) return r < 0.55 ? 'boost' : r < 0.8 ? 'ink' : 'shield';
  return r < 0.38 ? 'boost' : r < 0.68 ? 'ink' : 'shield';
}

function useItem(kart) {
  if (!kart.item || kart.finished) return;
  const item = kart.item;
  kart.item = null;
  if (item === 'boost') {
    kart.boostT = Math.max(kart.boostT, 1.7);
    if (kart.isPlayer) { sound.boost(); say('TURBO PEPPER!', '', 1.1); }
  } else if (item === 'shield') {
    kart.shieldT = 7;
    if (kart.isPlayer) { sound.shield(); say('BUBBLE SHIELD!', 'ink slides right off', 1.4); }
  } else if (item === 'ink') {
    // Splat the nearest kart ahead within range.
    let target = null, best = Infinity;
    for (const other of karts) {
      const gap = other.dist - kart.dist;
      if (other !== kart && gap > 0 && gap < 11000 && gap < best) { best = gap; target = other; }
    }
    if (target) {
      if (target.shieldT > 0) {
        if (kart.isPlayer) say(`${target.name}'S SHIELD BLOCKED IT!`, '', 1.4);
        if (target.isPlayer) say('SHIELD BLOCKED THE INK!', '', 1.4);
      } else {
        target.inkT = 2.6;
        spawnParticles(target, 'ink', 16);
        if (target.isPlayer) { inkScreenT = 2.2; sound.ink(); say('INKED!', 'steering is slippery', 1.6); }
        if (kart.isPlayer) { sound.ink(); say(`INKED ${target.name}!`, '', 1.4); }
      }
    } else if (kart.isPlayer) {
      say('INK SPLAT… NOBODY THERE', '', 1.2);
    }
  }
}

function spawnParticles(kart, kind, count) {
  for (let i = 0; i < count; i++) {
    particles.push({
      kind, kart,
      dx: (rng() - 0.5) * 90, dy: -rng() * 40,
      vx: (rng() - 0.5) * 160, vy: -40 - rng() * 120,
      life: 0.5 + rng() * 0.7, age: 0, size: 5 + rng() * 13,
    });
  }
}
function confetti(count = 130) {
  const colors = ['#ffd166', '#ff5d73', '#2ec4b6', '#8ecae6', '#f4f1e6', '#ff8fab'];
  for (let i = 0; i < count; i++) {
    particles.push({
      kind: 'confetti', kart: null,
      dx: rng() * W, dy: -30 - rng() * H * 0.35,
      vx: (rng() - 0.5) * 90, vy: 90 + rng() * 170,
      life: 2.6 + rng() * 1.6, age: 0, size: 5 + rng() * 7,
      color: colors[Math.floor(rng() * colors.length)], rot: rng() * 6.28,
    });
  }
}

// ---------------- race simulation ----------------

function curveAhead(dist, segmentsAhead) {
  let sum = 0, worst = 0;
  const base = Math.floor(dist / SEG_LEN);
  for (let i = 4; i < segmentsAhead; i++) {
    const seg = track.segments[((base + i) % track.count + track.count) % track.count];
    sum += seg.curve;
    if (Math.abs(seg.curve) > Math.abs(worst)) worst = seg.curve;
  }
  return { avg: sum / Math.max(1, segmentsAhead - 4), worst };
}

function collectPickups(kart) {
  const seg = track.findSegment(kart.dist);
  for (const orb of seg.orbs) {
    if (!orb.taken && Math.abs(kart.x - orb.lane) < 0.36 && kart.speed > 800) {
      orb.taken = true;
      orb.respawnAt = raceTime + 7;
      if (!kart.item) {
        kart.item = rollItem(kart);
        kart.itemDelay = 1.2 + rng() * 2.4;
        if (kart.isPlayer) {
          sound.pickup();
          say(ITEMS[kart.item].label + '!', 'SPACE to use', 1.5);
        }
      }
    }
  }
  if (seg.pad !== 99 && Math.abs(kart.x - seg.pad) < 0.32 && kart.speed > 1500) {
    if (kart.boostT < 0.75) {
      kart.boostT = 0.85;
      if (kart.isPlayer) sound.boost();
    }
  }
}

function updateKartCommon(kart, dt) {
  kart.boostT = Math.max(0, kart.boostT - dt);
  kart.shieldT = Math.max(0, kart.shieldT - dt);
  kart.inkT = Math.max(0, kart.inkT - dt);
  kart.bumpCd = Math.max(0, kart.bumpCd - dt);
  const prevLap = kart.lap;
  kart.dist += kart.speed * dt;
  kart.lap = clamp(Math.floor(kart.dist / track.length) + 1, 1, TOTAL_LAPS);
  if (kart.lap > prevLap && kart.dist > 0) {
    const lapTime = raceTime - kart.lapStart;
    kart.lastLap = lapTime;
    if (kart.bestLap === null || lapTime < kart.bestLap) kart.bestLap = lapTime;
    kart.lapStart = raceTime;
    if (kart.isPlayer && !kart.finished) {
      sound.lap();
      say(kart.lap === TOTAL_LAPS ? 'FINAL LAP!' : `LAP ${kart.lap}`,
        `last lap ${formatTime(lapTime)} · ${ordinal(positionOf(kart))} of 8`, 2.0);
      announce(`Lap ${kart.lap} of ${TOTAL_LAPS}, position ${positionOf(kart)}.`);
    }
  }
  if (!kart.finished && kart.dist >= TOTAL_LAPS * track.length) {
    kart.finished = true;
    kart.finishTime = raceTime;
    finishOrder.push(kart);
    if (kart.isPlayer) finishRace();
  }
  collectPickups(kart);
}

function maxSpeedFor(kart) {
  let max = MAX_SPEED * (kart.isPlayer ? 1 : kart.skill);
  if (kart.boostT > 0) max *= 1.42;
  if (kart.inkT > 0) max *= 0.45;
  return max;
}

function updatePlayer(dt, input) {
  const seg = track.findSegment(player.dist);
  const speedPct = player.speed / MAX_SPEED;
  const inked = player.inkT > 0;
  const steer = input.steer * (inked ? 0.55 : 1);
  player.steerVis = lerp(player.steerVis, steer, Math.min(1, dt * 10));

  // Drift: hold SHIFT while steering at speed to charge a release boost.
  const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && player.speed > MAX_SPEED * 0.42;
  if (wantDrift) {
    if (!player.drifting && Math.random() < 0.5) sound.drift();
    player.drifting = true;
    player.driftCharge = Math.min(1.6, player.driftCharge + dt);
    if (particles.length < 240) spawnParticles(player, 'smoke', 2);
  } else {
    if (player.drifting && player.driftCharge > 0.65) {
      player.boostT = Math.max(player.boostT, 0.7 + player.driftCharge * 0.55);
      sound.boost();
      say('DRIFT BOOST!', '', 0.9);
    }
    player.drifting = false;
    player.driftCharge = 0;
  }

  const dx = dt * 2.15 * speedPct * (player.drifting ? 1.35 : 1);
  player.x += steer * dx;
  player.x -= dx * speedPct * seg.curve * 0.215;      // centrifugal push
  if (inked) player.x += Math.sin(raceTime * 7) * dt * 0.35;
  player.x = clamp(player.x, -2.6, 2.6);

  const offroad = Math.abs(player.x) > 1.02;
  let max = maxSpeedFor(player);
  if (offroad) {
    max = Math.min(max, MAX_SPEED * 0.34);
    if (player.speed > max) shake = Math.max(shake, 0.35);
    if (player.speed > 2500 && particles.length < 240) spawnParticles(player, 'dust', 1);
  }
  if (input.throttle) {
    player.speed += (MAX_SPEED / 2.7) * dt * (player.boostT > 0 ? 1.5 : 1);
  } else if (input.brake) {
    player.speed -= (MAX_SPEED / 1.15) * dt;
  } else {
    player.speed -= (MAX_SPEED / 6.5) * dt;
  }
  if (player.speed > max) player.speed = Math.max(max, player.speed - MAX_SPEED * 0.85 * dt);
  player.speed = clamp(player.speed, 0, MAX_SPEED * 1.5);
  if (input.useItem) useItem(player);
  updateKartCommon(player, dt);
  sound.engine(clamp(player.speed / MAX_SPEED, 0, 1.2), input.throttle, player.boostT > 0);
}

function updateAI(kart, dt) {
  const ahead = curveAhead(kart.dist, 26);
  // Racing line: lean into the corner, keep a personal offset, dodge karts.
  let targetX = clamp(-ahead.avg * 0.085, -0.62, 0.62) + kart.aiOffset * 0.55;
  for (const other of karts) {
    if (other === kart) continue;
    const gap = other.dist - kart.dist;
    if (gap > 0 && gap < 2600 && Math.abs(other.x - kart.x) < 0.55) {
      targetX = clamp(other.x + (kart.x >= other.x ? 0.72 : -0.72), -0.85, 0.85);
      if (gap < 900 && kart.speed > other.speed) kart.speed = other.speed + 120;
    }
  }
  const steerRate = 1.5 * dt * clamp(kart.speed / MAX_SPEED, 0.15, 1);
  kart.x += clamp(targetX - kart.x, -steerRate, steerRate);
  kart.steerVis = clamp((targetX - kart.x) * 2, -1, 1);
  kart.x = clamp(kart.x, -0.95, 0.95);

  // Corner speed from the sharpest curve coming up, plus gentle rubber-band.
  let max = maxSpeedFor(kart);
  const cornerLimit = MAX_SPEED * kart.skill * (1 - Math.min(0.40, Math.abs(ahead.worst) * 0.052));
  if (kart.boostT <= 0) max = Math.min(max, Math.max(cornerLimit, MAX_SPEED * 0.52));
  const gapToPlayer = player.dist - kart.dist;
  if (gapToPlayer > 7000) max *= 1.045;
  else if (gapToPlayer < -7000) max *= 0.965;
  if (kart.finished) max = MAX_SPEED * 0.55;

  if (kart.speed < max) kart.speed += (MAX_SPEED / 2.85) * dt;
  else kart.speed = Math.max(max, kart.speed - MAX_SPEED * 0.7 * dt);
  kart.speed = clamp(kart.speed, 0, MAX_SPEED * 1.45);

  if (kart.item) {
    kart.itemDelay -= dt;
    if (kart.itemDelay <= 0) useItem(kart);
  }
  if (kart.boostT > 0 && particles.length < 240 && rng() < 0.35) spawnParticles(kart, 'flame', 1);
  updateKartCommon(kart, dt);
}

function collisions() {
  for (const kart of karts.slice(1)) {
    const gap = Math.abs(kart.dist - player.dist);
    if (gap < 430 && Math.abs(kart.x - player.x) < 0.44 && player.bumpCd <= 0) {
      player.bumpCd = 0.55;
      kart.bumpCd = 0.55;
      const push = player.x >= kart.x ? 1 : -1;
      player.x = clamp(player.x + push * 0.16, -2.4, 2.4);
      kart.x = clamp(kart.x - push * 0.12, -0.95, 0.95);
      if (player.speed > kart.speed) player.speed = kart.speed * 0.94 + 200;
      kart.speed *= 0.985;
      shake = Math.max(shake, 0.55);
      spawnParticles(player, 'spark', 10);
      sound.bump();
    }
  }
}

function finishRace() {
  state = 'finished';
  const place = finishOrder.indexOf(player) + 1;
  sound.fanfare(place <= 3);
  if (place <= 3) confetti(place === 1 ? 220 : 130);
  announce(`Finished ${ordinal(place)} of 8 in ${formatTime(player.finishTime)}.`);
}

function update(dt, input) {
  messageT = Math.max(0, messageT - dt);
  shake = Math.max(0, shake - dt * 1.6);
  inkScreenT = Math.max(0, inkScreenT - dt);
  for (const p of particles) {
    p.age += dt;
    p.dx += p.vx * dt; p.dy += p.vy * dt;
    if (p.kind === 'confetti') { p.rot += dt * 6; p.vy = Math.min(p.vy + 60 * dt, 230); }
  }
  particles = particles.filter((p) => p.age < p.life);
  // respawn item orbs
  for (const seg of track.segments) {
    for (const orb of seg.orbs) {
      if (orb.taken && raceTime >= orb.respawnAt) orb.taken = false;
    }
  }

  if (state === 'countdown') {
    countT -= dt;
    const beepAt = Math.ceil(countT);
    if (beepAt !== lastBeep && beepAt >= 0 && beepAt <= 3) {
      lastBeep = beepAt;
      sound.beep(beepAt === 0);
    }
    if (countT <= 0) {
      state = 'race';
      say('GO!', 'three laps · first across the line wins', 1.4);
      for (const kart of karts) kart.lapStart = 0;
    }
    return;
  }
  if (state !== 'race' && state !== 'finished') return;
  raceTime += dt;
  if (state === 'race') updatePlayer(dt, input);
  else {
    // victory lap coast
    player.speed = Math.max(MAX_SPEED * 0.4, player.speed - MAX_SPEED * 0.25 * dt);
    player.x = lerp(player.x, 0, dt * 0.7);
    updateKartCommon(player, dt);
  }
  for (const kart of karts.slice(1)) updateAI(kart, dt);
  collisions();
  const seg = track.findSegment(player.dist);
  skyOffset += seg.curve * (player.speed / MAX_SPEED) * dt * 0.006;
  hillOffset += seg.curve * (player.speed / MAX_SPEED) * dt * 0.02;
}

function formatTime(t) {
  if (t === null || t === undefined) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

// Autopilot used for the screenshot scenes and the headless self-test: it
// drives the real rules, so staged frames are honest gameplay.
function autopilot() {
  const ahead = curveAhead(player.dist, 30);
  let targetX = clamp(-ahead.avg * 0.09, -0.62, 0.62);
  if (!player.item) {
    const base = Math.floor(player.dist / SEG_LEN);
    outer: for (let i = 2; i < 26; i++) {
      const seg = track.segments[((base + i) % track.count + track.count) % track.count];
      for (const orb of seg.orbs) {
        if (!orb.taken) { targetX = orb.lane; break outer; }
      }
    }
  }
  for (const kart of karts.slice(1)) {
    const gap = kart.dist - player.dist;
    if (gap > 0 && gap < 3000 && Math.abs(kart.x - player.x) < 0.55) {
      targetX = clamp(kart.x + (player.x >= kart.x ? 0.78 : -0.78), -0.88, 0.88);
    }
  }
  const steer = clamp((targetX - player.x) * 2.6, -1, 1);
  const brake = Math.abs(ahead.worst) > 4.6 && player.speed > MAX_SPEED * 0.86;
  let use = false;
  if (player.item === 'shield') use = true;
  else if (player.item === 'boost' && Math.abs(ahead.worst) < 3) use = true;
  else if (player.item === 'ink') {
    use = karts.some((k) => k !== player && k.dist > player.dist && k.dist - player.dist < 9000);
  }
  return {
    steer, throttle: !brake, brake,
    drift: Math.abs(ahead.worst) > 3.4 && Math.abs(steer) > 0.4,
    useItem: use,
  };
}

// ---------------- rendering ----------------

const COLORS = {
  sky: ['#241447', '#5b2a6e', '#c94f6d', '#ff9a56', '#ffc46b'],
  groundA: '#1c6b57', groundB: '#175c4b',
  sandA: '#e8b06a', sandB: '#dda257',
  roadA: '#41445c', roadB: '#3a3d52',
  rumbleA: '#e8483f', rumbleB: '#fff3d6',
  lane: '#ffe9b8',
  fog: 'rgba(64,38,92,',
};

function project(p, camX, camY, camZ) {
  p.camera.x = (p.world.x || 0) - camX;
  p.camera.y = p.world.y - camY;
  p.camera.z = p.world.z - camZ;
  p.screen.scale = CAM_DEPTH / Math.max(1, p.camera.z);
  p.screen.x = Math.round(W / 2 + (p.screen.scale * p.camera.x * W) / 2);
  p.screen.y = Math.round(H / 2 - (p.screen.scale * p.camera.y * H) / 2);
  p.screen.w = Math.round((p.screen.scale * ROAD_W * W) / 2);
}

function polygon(x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}

function renderSegment(seg) {
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const c = seg.color;
  // ground: harbour grass, with a sand shoulder band beside the kerbs
  ctx.fillStyle = c ? COLORS.groundA : COLORS.groundB;
  ctx.fillRect(0, p2.y, W, p1.y - p2.y);
  const r1 = p1.w * 1.14, r2 = p2.w * 1.14;
  polygon(p1.x - r1 - p1.w * 0.55, p1.y, p1.x - r1, p1.y, p2.x - r2, p2.y, p2.x - r2 - p2.w * 0.55, p2.y, c ? COLORS.sandA : COLORS.sandB);
  polygon(p1.x + r1, p1.y, p1.x + r1 + p1.w * 0.55, p1.y, p2.x + r2 + p2.w * 0.55, p2.y, p2.x + r2, p2.y, c ? COLORS.sandA : COLORS.sandB);
  // rumble strips
  polygon(p1.x - r1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - r2, p2.y, c ? COLORS.rumbleA : COLORS.rumbleB);
  polygon(p1.x + p1.w, p1.y, p1.x + r1, p1.y, p2.x + r2, p2.y, p2.x + p2.w, p2.y, c ? COLORS.rumbleA : COLORS.rumbleB);
  // asphalt
  polygon(p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y, c ? COLORS.roadA : COLORS.roadB);
  if (seg.index < 2) {
    // start/finish checkerboard
    const cells = 12;
    for (let i = 0; i < cells; i++) {
      const fx1 = -1 + (2 * i) / cells, fx2 = -1 + (2 * (i + 1)) / cells;
      polygon(p1.x + fx1 * p1.w, p1.y, p1.x + fx2 * p1.w, p1.y,
        p2.x + fx2 * p2.w, p2.y, p2.x + fx1 * p2.w, p2.y,
        (i + seg.index) % 2 ? '#17152a' : '#fff8e7');
    }
  } else if (c) {
    // lane dashes
    for (const laneX of [-1 / 3, 1 / 3]) {
      const lw1 = Math.max(1, p1.w * 0.012), lw2 = Math.max(1, p2.w * 0.012);
      polygon(p1.x + laneX * p1.w - lw1, p1.y, p1.x + laneX * p1.w + lw1, p1.y,
        p2.x + laneX * p2.w + lw2, p2.y, p2.x + laneX * p2.w - lw2, p2.y, COLORS.lane);
    }
  }
  if (seg.pad !== 99) drawPad(seg);
  if (seg.fog > 0.01) {
    ctx.fillStyle = COLORS.fog + seg.fog.toFixed(3) + ')';
    ctx.fillRect(0, p2.y, W, p1.y - p2.y);
  }
}

function drawPad(seg) {
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const lane = seg.pad, half = 0.21;
  const x1a = p1.x + (lane - half) * p1.w, x1b = p1.x + (lane + half) * p1.w;
  const x2a = p2.x + (lane - half) * p2.w, x2b = p2.x + (lane + half) * p2.w;
  const pulse = 0.75 + 0.25 * Math.sin(raceTime * 6 + seg.index);
  polygon(x1a, p1.y, x1b, p1.y, x2b, p2.y, x2a, p2.y, `rgba(46,196,182,${0.55 * pulse})`);
  // chevron
  const mx1 = (x1a + x1b) / 2, mx2 = (x2a + x2b) / 2;
  ctx.fillStyle = `rgba(255,243,214,${0.9 * pulse})`;
  ctx.beginPath();
  ctx.moveTo(x1a + (x1b - x1a) * 0.18, p1.y);
  ctx.lineTo(mx1, lerp(p1.y, p2.y, 0.55));
  ctx.lineTo(x1a + (x1b - x1a) * 0.82, p1.y);
  ctx.lineTo(mx2, lerp(p2.y, p1.y, 0.25));
  ctx.closePath(); ctx.fill();
}

function drawSky() {
  const horizon = H * 0.52;
  const grad = ctx.createLinearGradient(0, 0, 0, horizon * 1.15);
  COLORS.sky.forEach((col, i) => grad.addColorStop(i / (COLORS.sky.length - 1), col));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // stars in the indigo
  ctx.fillStyle = 'rgba(255,244,214,0.8)';
  let s = 999;
  for (let i = 0; i < 90; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const x = ((s % 1000) / 1000) * W;
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const y = ((s % 1000) / 1000) * horizon * 0.42;
    ctx.globalAlpha = 0.25 + ((i * 37) % 10) / 14;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
  // setting sun, drifting with the road's curvature
  const sunX = W * (0.5 - (skyOffset % 1) * 0.55);
  const sunY = horizon - H * 0.055;
  const glow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, H * 0.42);
  glow.addColorStop(0, 'rgba(255,196,107,0.9)');
  glow.addColorStop(0.35, 'rgba(255,138,92,0.35)');
  glow.addColorStop(1, 'rgba(255,120,90,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, horizon + 4);
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(sunX, sunY, H * 0.062, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath(); ctx.arc(sunX, sunY, H * 0.048, 0, Math.PI * 2); ctx.fill();
  // clouds
  ctx.fillStyle = 'rgba(255,183,165,0.5)';
  for (let i = 0; i < 7; i++) {
    const cx = (((i * 0.23 - skyOffset * 0.35) % 1.3 + 1.3) % 1.3 - 0.15) * W;
    const cy = H * (0.08 + (i % 3) * 0.075);
    const cw = W * (0.10 + (i % 4) * 0.03);
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, H * 0.018, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.4, cy + 6, cw * 0.6, H * 0.014, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // far headland + lighthouse + harbour cranes (parallax silhouette)
  ctx.fillStyle = '#3a2760';
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  for (let x = 0; x <= W; x += 32) {
    const t = x / W + hillOffset;
    ctx.lineTo(x, horizon - H * (0.035 + 0.045 * Math.abs(Math.sin(t * 9.2)) + 0.02 * Math.sin(t * 23)));
  }
  ctx.lineTo(W, horizon); ctx.closePath(); ctx.fill();
  const lhX = W * (0.82 - ((hillOffset * 1.4) % 1.2));
  if (lhX > -60 && lhX < W + 60) drawLighthouse(lhX, horizon);
  ctx.fillStyle = '#2e1f52';
  for (let i = 0; i < 3; i++) {
    const cx = W * (0.12 + i * 0.3 - ((hillOffset * 1.15) % 0.9));
    if (cx < -140 || cx > W + 140) continue;
    const base = horizon, top = horizon - H * 0.16;
    ctx.fillRect(cx, top, 7, base - top);
    ctx.fillRect(cx - 46, top, 128, 7);
    ctx.fillRect(cx + 74, top, 3, H * 0.07);
    ctx.fillRect(cx + 62, top + H * 0.07, 27, 12);
  }
  // distant ground below the horizon, so hill crests occlude road into
  // dusk grass rather than sky
  const ground = ctx.createLinearGradient(0, horizon, 0, H);
  ground.addColorStop(0, '#2a7a63');
  ground.addColorStop(0.25, '#1c6b57');
  ground.addColorStop(1, '#175c4b');
  ctx.fillStyle = ground;
  ctx.fillRect(0, horizon, W, H - horizon);
  // sea shimmer either side of the road's vanishing point
  ctx.fillStyle = '#274b73';
  ctx.fillRect(0, horizon, W, 3);
}

function drawLighthouse(x, horizon) {
  const hgt = H * 0.21, wdt = H * 0.035;
  ctx.fillStyle = '#241847';
  ctx.beginPath(); ctx.ellipse(x, horizon, wdt * 2.4, 10, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? '#e8483f' : '#fff3d6';
    const y1 = horizon - (hgt * i) / 4, y2 = horizon - (hgt * (i + 1)) / 4;
    const w1 = wdt * (1 - i * 0.13), w2 = wdt * (1 - (i + 1) * 0.13);
    polygon(x - w1, y1, x + w1, y1, x + w2, y2, x - w2, y2, ctx.fillStyle);
  }
  ctx.fillStyle = '#241847';
  ctx.fillRect(x - wdt * 0.75, horizon - hgt - 14, wdt * 1.5, 14);
  const lampY = horizon - hgt - 7;
  const beam = ctx.createRadialGradient(x, lampY, 2, x, lampY, H * 0.2);
  beam.addColorStop(0, 'rgba(255,233,184,0.95)');
  beam.addColorStop(1, 'rgba(255,233,184,0)');
  ctx.fillStyle = beam;
  ctx.beginPath(); ctx.arc(x, lampY, H * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff8e7';
  ctx.beginPath(); ctx.arc(x, lampY, 6, 0, Math.PI * 2); ctx.fill();
}

function drawSpriteClipped(img, destX, destY, destW, destH, clipY) {
  const clipH = clipY ? Math.max(0, destY + destH - clipY) : 0;
  if (clipH >= destH) return;
  if (clipH > 0) {
    ctx.drawImage(img, 0, 0, img.width, img.height * (1 - clipH / destH),
      destX, destY, destW, destH - clipH);
  } else {
    ctx.drawImage(img, destX, destY, destW, destH);
  }
}

function drawOrb(x, y, r) {
  const bob = Math.sin(raceTime * 4 + x * 0.01) * r * 0.18;
  const cy = y - r * 1.15 + bob;
  const glow = ctx.createRadialGradient(x, cy, r * 0.2, x, cy, r * 2.1);
  glow.addColorStop(0, 'rgba(255,209,102,0.75)');
  glow.addColorStop(1, 'rgba(255,209,102,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, cy, r * 2.1, 0, Math.PI * 2); ctx.fill();
  const body = ctx.createRadialGradient(x - r * 0.35, cy - r * 0.4, r * 0.15, x, cy, r);
  body.addColorStop(0, '#fff8e7'); body.addColorStop(0.45, '#ffd166'); body.addColorStop(1, '#f2762e');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(x, cy, r, 0, Math.PI * 2); ctx.fill();
  // star
  ctx.fillStyle = '#c92a4b';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.3 : r * 0.62;
    const px = x + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  // ring
  ctx.strokeStyle = 'rgba(255,243,214,0.85)';
  ctx.lineWidth = Math.max(1.5, r * 0.09);
  ctx.beginPath(); ctx.ellipse(x, cy + r * 0.55, r * 1.25, r * 0.34, 0, 0, Math.PI * 2); ctx.stroke();
}

function drawGantry(seg) {
  const p = seg.p1.screen;
  if (p.w < 30) return;
  const postW = Math.max(4, p.w * 0.055);
  const topY = p.y - p.w * 1.28;
  const leftX = p.x - p.w * 1.32, rightX = p.x + p.w * 1.32;
  ctx.fillStyle = '#2c2a44';
  ctx.fillRect(leftX - postW / 2, topY, postW, p.y - topY);
  ctx.fillRect(rightX - postW / 2, topY, postW, p.y - topY);
  // banner
  const bh = p.w * 0.30;
  const grad = ctx.createLinearGradient(0, topY, 0, topY + bh);
  grad.addColorStop(0, '#c92a4b'); grad.addColorStop(1, '#8f1d38');
  ctx.fillStyle = grad;
  ctx.fillRect(leftX, topY, rightX - leftX, bh);
  // checker trim
  const cells = 16, cw = (rightX - leftX) / cells;
  for (let i = 0; i < cells; i++) {
    ctx.fillStyle = i % 2 ? '#17152a' : '#fff8e7';
    ctx.fillRect(leftX + i * cw, topY + bh, cw, bh * 0.22);
  }
  ctx.fillStyle = '#fff3d6';
  ctx.font = `900 ${Math.round(bh * 0.62)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('LANTERN BAY GP', p.x, topY + bh * 0.54);
  // pennant strings
  for (const side of [-1, 1]) {
    const x0 = p.x + side * p.w * 1.32;
    ctx.strokeStyle = 'rgba(255,243,214,0.7)';
    ctx.lineWidth = Math.max(1, p.w * 0.008);
    ctx.beginPath(); ctx.moveTo(x0, topY); ctx.quadraticCurveTo(x0 + side * p.w * 0.5, topY + bh * 0.8, x0 + side * p.w * 0.95, topY + bh * 0.2); ctx.stroke();
    const cols = ['#ffd166', '#2ec4b6', '#ff8fab', '#8ecae6'];
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      const fx = x0 + side * p.w * 0.95 * t;
      const fy = topY + bh * (0.8 * Math.sin(t * Math.PI) + 0.2 * t);
      ctx.fillStyle = cols[i % 4];
      ctx.beginPath();
      ctx.moveTo(fx, fy); ctx.lineTo(fx + side * p.w * 0.09, fy + bh * 0.06); ctx.lineTo(fx, fy + bh * 0.34);
      ctx.closePath(); ctx.fill();
    }
  }
}

function kartScreenPos(kart) {
  // Where a kart sits on screen, for particles that trail it.
  const seg = track.findSegment(kart.dist);
  return seg;
}

function render() {
  ctx.save();
  if (shake > 0) {
    ctx.translate((rng() - 0.5) * shake * 14, (rng() - 0.5) * shake * 10);
  }
  drawSky();

  // Camera position wraps with the lap; kart distances keep counting up
  // for laps/positions, but projection works inside one lap.
  const rawPos = player.dist - PLAYER_Z;
  const position = ((rawPos % track.length) + track.length) % track.length;
  const baseSeg = track.findSegment(position);
  const basePct = (((position % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN;
  const playerSeg = track.findSegment(player.dist);
  const playerPct = (((player.dist % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN;
  const playerY = lerp(playerSeg.p1.world.y, playerSeg.p2.world.y, playerPct);

  // bucket karts into segments
  for (const seg of track.segments) seg.karts.length = 0;
  for (const kart of karts.slice(1)) track.findSegment(kart.dist).karts.push(kart);

  let maxY = H;
  let x = 0;
  let dx = -(baseSeg.curve * basePct);
  const drawn = [];
  for (let n = 0; n < DRAW_DIST; n++) {
    const seg = track.segments[(baseSeg.index + n) % track.count];
    seg.looped = seg.index < baseSeg.index;
    seg.fog = Math.pow(n / DRAW_DIST, 2.1) * 0.82;
    seg.clip = maxY;
    const camZ = position - (seg.looped ? track.length : 0);
    project(seg.p1, player.x * ROAD_W - x, playerY + CAM_H, camZ);
    project(seg.p2, player.x * ROAD_W - x - dx, playerY + CAM_H, camZ);
    x += dx;
    dx += seg.curve;
    if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) continue;
    renderSegment(seg);
    drawn.push(seg);
    maxY = seg.p1.screen.y;
  }

  // sprites, orbs and rival karts, far to near
  for (let n = drawn.length - 1; n >= 0; n--) {
    const seg = drawn[n];
    const scale = seg.p1.screen.scale;
    for (const spr of seg.sprites) {
      const img = scenery[spr.kind];
      const destW = (scale * SCENERY_W[spr.kind] * ROAD_W * W) / 2 * spr.scale;
      const destH = destW * (img.height / img.width);
      const destX = seg.p1.screen.x + (scale * spr.offset * ROAD_W * W) / 2 - destW / 2;
      const destY = seg.p1.screen.y - destH;
      drawSpriteClipped(img, destX, destY, destW, destH, seg.clip);
      if (seg.fog > 0.03) {
        ctx.fillStyle = COLORS.fog + (seg.fog * 0.85).toFixed(3) + ')';
        ctx.fillRect(destX, Math.max(destY, 0), destW, Math.min(destH, seg.clip - destY));
      }
    }
    for (const orb of seg.orbs) {
      if (orb.taken) continue;
      const ox = seg.p1.screen.x + (scale * orb.lane * ROAD_W * W) / 2;
      const r = clamp((scale * 0.17 * ROAD_W * W) / 2, 2, 52);
      if (seg.p1.screen.y < seg.clip + r * 3) drawOrb(ox, seg.p1.screen.y, r);
    }
    for (const kart of seg.karts) drawRival(kart, seg);
    if (seg.index === 0) drawGantry(seg);
  }

  drawPlayerKart();
  drawParticles();
  ctx.restore();

  if (inkScreenT > 0) drawInkScreen();
  if (player.boostT > 0 && state === 'race') drawSpeedLines();
  drawHUD();
}

function drawRival(kart, seg) {
  const pct = (((kart.dist % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN;
  const scale = lerp(seg.p1.screen.scale, seg.p2.screen.scale, pct);
  const destW = (scale * 0.36 * ROAD_W * W) / 2;
  if (destW < 4) return;
  const destH = destW * (kart.sprite.height / kart.sprite.width);
  const roadX = lerp(seg.p1.screen.x, seg.p2.screen.x, pct);
  const roadY = lerp(seg.p1.screen.y, seg.p2.screen.y, pct);
  const destX = roadX + (scale * kart.x * ROAD_W * W) / 2 - destW / 2;
  const bounce = Math.abs(Math.sin(raceTime * 9 + kart.wobble)) * destH * 0.02 * clamp(kart.speed / MAX_SPEED, 0, 1);
  const destY = roadY - destH - bounce;
  // clip against the hill crest in screen space, then draw leaning
  const clipH = Math.max(0, destY + destH - seg.clip);
  if (clipH < destH) {
    ctx.save();
    ctx.translate(destX + destW / 2, destY + destH);
    ctx.rotate(clamp(kart.steerVis, -1, 1) * 0.06);
    if (kart.inkT > 0) ctx.globalAlpha = 0.92;
    const srcH = kart.sprite.height * (1 - clipH / destH);
    ctx.drawImage(kart.sprite, 0, 0, kart.sprite.width, srcH,
      -destW / 2, -destH, destW, destH - clipH);
    ctx.restore();
  }
  if (kart.shieldT > 0) {
    ctx.strokeStyle = 'rgba(89,194,255,0.85)';
    ctx.lineWidth = Math.max(1.5, destW * 0.02);
    ctx.fillStyle = 'rgba(89,194,255,0.16)';
    ctx.beginPath();
    ctx.ellipse(destX + destW / 2, destY + destH * 0.55, destW * 0.58, destH * 0.62, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  if (kart.boostT > 0) drawFlames(destX + destW / 2, destY + destH * 0.86, destW * 0.30);
  if (kart.inkT > 0) {
    ctx.fillStyle = 'rgba(43,16,84,0.75)';
    ctx.beginPath();
    ctx.ellipse(destX + destW / 2, destY + destH * 0.34, destW * 0.30, destH * 0.24, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // name tag when close enough to read
  if (destW > 74) {
    ctx.font = `800 ${Math.round(clamp(destW * 0.11, 11, 19))}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(20,14,44,0.55)';
    const label = `${positionOf(kart)} ${kart.name}`;
    const tw = ctx.measureText(label).width + 14;
    roundRectPath(destX + destW / 2 - tw / 2, destY - 26, tw, 21, 9); ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.fillText(label, destX + destW / 2, destY - 7);
  }
}

function roundRectPath(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFlames(cx, cy, size) {
  for (const side of [-1, 1]) {
    const fx = cx + side * size * 0.55;
    const len = size * (1.5 + Math.random() * 0.9);
    const grad = ctx.createLinearGradient(fx, cy, fx, cy + len);
    grad.addColorStop(0, 'rgba(255,243,214,0.95)');
    grad.addColorStop(0.35, 'rgba(255,170,60,0.9)');
    grad.addColorStop(0.7, 'rgba(255,90,60,0.65)');
    grad.addColorStop(1, 'rgba(255,60,60,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(fx - size * 0.30, cy);
    ctx.quadraticCurveTo(fx, cy + len, fx + size * 0.30, cy);
    ctx.closePath(); ctx.fill();
  }
}

function playerKartRect() {
  const scaleBase = Math.min(W, H * 1.6);
  const destW = scaleBase * 0.30;
  const destH = destW * (player.sprite.height / player.sprite.width);
  const cx = W / 2 - player.steerVis * W * 0.012;
  const bounce = Math.abs(Math.sin(raceTime * 11)) * 3 * clamp(player.speed / MAX_SPEED, 0, 1)
    + (Math.abs(player.x) > 1.02 && player.speed > 2000 ? Math.random() * 5 : 0);
  return { x: cx - destW / 2, y: H - destH - H * 0.018 - bounce, w: destW, h: destH, cx };
}

function drawPlayerKart() {
  const r = playerKartRect();
  if (player.boostT > 0) drawFlames(r.cx, r.y + r.h * 0.86, r.w * 0.30);
  ctx.save();
  ctx.translate(r.cx, r.y + r.h);
  const lean = player.steerVis * 0.055 + (player.drifting ? player.steerVis * 0.16 : 0);
  ctx.rotate(lean);
  ctx.drawImage(player.sprite, -r.w / 2, -r.h, r.w, r.h);
  ctx.restore();
  if (player.shieldT > 0) {
    ctx.strokeStyle = 'rgba(89,194,255,0.9)';
    ctx.lineWidth = 3.5;
    ctx.fillStyle = 'rgba(89,194,255,0.13)';
    ctx.beginPath();
    ctx.ellipse(r.cx, r.y + r.h * 0.55, r.w * 0.60, r.h * 0.64, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(r.cx - r.w * 0.2, r.y + r.h * 0.34, r.w * 0.16, r.h * 0.10, -0.6, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (player.drifting || player.driftCharge > 0) {
    // drift charge bar under the kart
    const bw = r.w * 0.72, bx = r.cx - bw / 2, by = H - 26;
    ctx.fillStyle = 'rgba(20,14,44,0.6)';
    roundRectPath(bx, by, bw, 11, 5); ctx.fill();
    const pct = clamp(player.driftCharge / 1.1, 0, 1);
    ctx.fillStyle = pct >= 0.6 ? '#ffd166' : '#59c2ff';
    if (pct > 0) { roundRectPath(bx + 2, by + 2, (bw - 4) * pct, 7, 3); ctx.fill(); }
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff3d6';
    ctx.fillText(pct >= 0.6 ? 'RELEASE FOR BOOST!' : 'DRIFTING…', r.cx, by - 6);
  }
}

function drawParticles() {
  const r = playerKartRect();
  for (const p of particles) {
    const t = p.age / p.life;
    if (p.kind === 'confetti') {
      ctx.save();
      ctx.translate(p.dx, p.dy);
      ctx.rotate(p.rot);
      ctx.globalAlpha = 1 - t * t;
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
      continue;
    }
    // kart-trail particles anchor to the player kart, or fade near rivals
    let bx = r.cx, by = r.y + r.h * 0.9;
    if (p.kart && !p.kart.isPlayer) continue;   // rival trails are flames only
    const colors = {
      smoke: `rgba(240,238,250,${0.5 * (1 - t)})`,
      dust: `rgba(232,176,106,${0.55 * (1 - t)})`,
      spark: `rgba(255,209,102,${0.95 * (1 - t)})`,
      ink: `rgba(67,32,130,${0.8 * (1 - t)})`,
      flame: `rgba(255,140,66,${0.7 * (1 - t)})`,
    };
    ctx.fillStyle = colors[p.kind] || colors.smoke;
    ctx.beginPath();
    ctx.arc(bx + p.dx, by + p.dy, p.size * (0.6 + t), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawInkScreen() {
  const a = clamp(inkScreenT / 2.2, 0, 1);
  ctx.fillStyle = `rgba(43,16,84,${0.55 * a})`;
  let s = 4242;
  for (let i = 0; i < 26; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const x = ((s % 1000) / 1000) * W;
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const y = ((s % 1000) / 1000) * H * 0.75;
    const r = 18 + ((i * 53) % 70);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + r * 0.7, y + r * 0.5, r * 0.45, 0, Math.PI * 2); ctx.fill();
  }
}

function drawSpeedLines() {
  ctx.strokeStyle = 'rgba(255,243,214,0.35)';
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    const y = ((i * 173 + raceTime * 900) % H);
    const x = side > 0 ? W - (i * 37) % (W * 0.16) : (i * 41) % (W * 0.16);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - side * 26, y + 64);
    ctx.stroke();
  }
}

// ---------------- HUD ----------------

function panel(x, y, w, h, alpha = 0.52) {
  ctx.fillStyle = `rgba(24,17,52,${alpha})`;
  roundRectPath(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,184,0.35)';
  ctx.lineWidth = 1.5; ctx.stroke();
}

function drawItemIcon(kind, cx, cy, size) {
  if (kind === 'boost') {
    // turbo pepper
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(0.5);
    const g = ctx.createLinearGradient(0, -size, 0, size);
    g.addColorStop(0, '#ff7a59'); g.addColorStop(1, '#d92b2b');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.75);
    ctx.quadraticCurveTo(size * 0.85, -size * 0.3, size * 0.35, size * 0.55);
    ctx.quadraticCurveTo(size * 0.1, size * 0.95, -size * 0.25, size * 0.8);
    ctx.quadraticCurveTo(-size * 0.55, size * 0.1, -size * 0.4, -size * 0.55);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#1e7a5a'; ctx.lineWidth = size * 0.16; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -size * 0.75); ctx.quadraticCurveTo(size * 0.2, -size * 1.05, size * 0.45, -size * 1.0); ctx.stroke();
    ctx.restore();
  } else if (kind === 'shield') {
    ctx.strokeStyle = '#59c2ff'; ctx.lineWidth = size * 0.13;
    ctx.fillStyle = 'rgba(89,194,255,0.22)';
    ctx.beginPath(); ctx.arc(cx, cy, size * 0.82, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = size * 0.09;
    ctx.beginPath(); ctx.arc(cx, cy, size * 0.6, Math.PI * 1.05, Math.PI * 1.55); ctx.stroke();
    ctx.fillStyle = '#dff4ff';
    ctx.beginPath(); ctx.arc(cx + size * 0.25, cy + size * 0.3, size * 0.13, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'ink') {
    ctx.fillStyle = '#432082';
    ctx.beginPath();
    ctx.moveTo(cx, cy - size * 0.95);
    ctx.quadraticCurveTo(cx + size * 0.75, cy + size * 0.1, cx + size * 0.55, cy + size * 0.55);
    ctx.quadraticCurveTo(cx + size * 0.3, cy + size * 0.95, cx - size * 0.2, cy + size * 0.85);
    ctx.quadraticCurveTo(cx - size * 0.8, cy + size * 0.55, cx - size * 0.6, cy - size * 0.05);
    ctx.quadraticCurveTo(cx - size * 0.4, cy - size * 0.55, cx, cy - size * 0.95);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(cx - size * 0.25, cy + size * 0.25, size * 0.14, size * 0.24, 0.4, 0, Math.PI * 2); ctx.fill();
  }
}

function drawMinimap(x, y, w, h) {
  panel(x, y, w, h, 0.5);
  const pad = 12;
  const pts = track.outline;
  const px = (p) => x + pad + p.x * (w - pad * 2);
  const py = (p) => y + pad + p.y * (h - pad * 2);
  ctx.strokeStyle = 'rgba(255,243,214,0.9)';
  ctx.lineWidth = 5; ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => { if (i === 0) ctx.moveTo(px(p), py(p)); else ctx.lineTo(px(p), py(p)); });
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = 'rgba(65,68,92,0.95)';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  // start tick
  ctx.fillStyle = '#fff8e7';
  ctx.fillRect(px(pts[0]) - 4, py(pts[0]) - 1.5, 8, 3);
  for (const kart of karts.slice(1)) {
    const idx = Math.floor((((kart.dist % track.length) + track.length) % track.length) / SEG_LEN) % track.count;
    const p = pts[idx];
    ctx.fillStyle = kart.body;
    ctx.beginPath(); ctx.arc(px(p), py(p), 4.2, 0, Math.PI * 2); ctx.fill();
  }
  const pIdx = Math.floor((((player.dist % track.length) + track.length) % track.length) / SEG_LEN) % track.count;
  const pp = pts[pIdx];
  ctx.fillStyle = '#ffd166';
  ctx.strokeStyle = '#fff8e7'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(px(pp), py(pp), 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

function drawHUD() {
  const pos = positionOf(player);
  // position + lap, top left
  panel(16, 14, 196, 96);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText(ordinal(pos), 30, 68);
  ctx.fillStyle = '#fff3d6';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText('/ 8', 118, 68);
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillText(`LAP ${player.lap}/${TOTAL_LAPS}`, 30, 98);
  if (player.bestLap) {
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,243,214,0.75)';
    ctx.fillText(`best ${formatTime(player.bestLap)}`, 122, 98);
  }
  // race clock, top centre
  panel(W / 2 - 78, 14, 156, 46);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3d6';
  ctx.font = '900 27px system-ui, sans-serif';
  ctx.fillText(formatTime(raceTime), W / 2, 48);
  // minimap, top right
  const mapW = Math.min(196, W * 0.19), mapH = mapW * 0.82;
  drawMinimap(W - mapW - 16, 14, mapW, mapH);

  // item slot, bottom left
  const slot = 92;
  panel(16, H - slot - 16, slot + 66, slot);
  if (player.item) {
    const pulse = 1 + Math.sin(raceTime * 6) * 0.05;
    drawItemIcon(player.item, 16 + slot / 2, H - 16 - slot / 2, 30 * pulse);
    ctx.fillStyle = '#fff3d6';
    ctx.font = '900 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const words = ITEMS[player.item].label.split(' ');
    ctx.fillText(words[0], 16 + slot + 2, H - 16 - slot / 2 - 4);
    ctx.fillText(words[1] || '', 16 + slot + 2, H - 16 - slot / 2 + 16);
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,243,214,0.7)';
    ctx.fillText('SPACE', 16 + slot + 2, H - 16 - slot / 2 + 36);
  } else {
    ctx.strokeStyle = 'rgba(255,243,214,0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.arc(16 + slot / 2, H - 16 - slot / 2, 30, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,243,214,0.65)';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('NO ITEM', 16 + slot + 2, H - 16 - slot / 2 - 2);
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText('grab a star orb', 16 + slot + 2, H - 16 - slot / 2 + 17);
  }

  // speedometer, bottom right
  const kmh = Math.round((player.speed / MAX_SPEED) * 148);
  panel(W - 196, H - 108, 180, 92);
  ctx.textAlign = 'right';
  ctx.fillStyle = player.boostT > 0 ? '#ffb84d' : '#fff3d6';
  ctx.font = '900 50px system-ui, sans-serif';
  ctx.fillText(String(kmh), W - 74, H - 44);
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText('km/h', W - 28, H - 44);
  // speed bar
  ctx.fillStyle = 'rgba(255,243,214,0.18)';
  roundRectPath(W - 180, H - 34, 148, 9, 4); ctx.fill();
  const pct = clamp(player.speed / (MAX_SPEED * 1.42), 0, 1);
  const barGrad = ctx.createLinearGradient(W - 180, 0, W - 32, 0);
  barGrad.addColorStop(0, '#2ec4b6'); barGrad.addColorStop(0.7, '#ffd166'); barGrad.addColorStop(1, '#ff5a3c');
  ctx.fillStyle = barGrad;
  if (pct > 0.01) { roundRectPath(W - 180, H - 34, 148 * pct, 9, 4); ctx.fill(); }

  // centre message
  if (messageT > 0 && message) {
    const a = clamp(messageT / 0.4, 0, 1);
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(24,17,52,0.85)';
    ctx.strokeText(message, W / 2, H * 0.30);
    ctx.fillStyle = '#ffd166';
    ctx.fillText(message, W / 2, H * 0.30);
    if (subMessage) {
      ctx.font = '800 21px system-ui, sans-serif';
      ctx.lineWidth = 6;
      ctx.strokeText(subMessage, W / 2, H * 0.30 + 36);
      ctx.fillStyle = '#fff3d6';
      ctx.fillText(subMessage, W / 2, H * 0.30 + 36);
    }
    ctx.globalAlpha = 1;
  }

  if (state === 'countdown' && !titleBanner) drawCountdown();
  if (state === 'title' || titleBanner) drawTitle();
  if (state === 'finished') drawFinish();
  if (paused) {
    ctx.fillStyle = 'rgba(18,12,40,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff3d6';
    ctx.font = '900 48px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', W / 2, H / 2);
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.fillText('P to resume · R to restart', W / 2, H / 2 + 40);
  }
}

function drawCountdown() {
  const n = Math.ceil(countT);
  // start lights
  const cy = H * 0.24, r = 30, gap = 82;
  panel(W / 2 - gap - r - 18, cy - r - 16, gap * 2 + r * 2 + 36, r * 2 + 32, 0.62);
  for (let i = 0; i < 3; i++) {
    const lit = countT <= 3 - i;
    ctx.fillStyle = lit ? '#ff4040' : 'rgba(255,243,214,0.18)';
    if (lit) { ctx.shadowColor = '#ff4040'; ctx.shadowBlur = 26; }
    ctx.beginPath(); ctx.arc(W / 2 + (i - 1) * gap, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.textAlign = 'center';
  ctx.font = '900 92px system-ui, sans-serif';
  ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(24,17,52,0.85)';
  const label = n >= 1 ? String(n) : 'GO!';
  ctx.strokeText(label, W / 2, H * 0.46);
  ctx.fillStyle = n >= 1 ? '#fff3d6' : '#7bf1a8';
  ctx.fillText(label, W / 2, H * 0.46);
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillStyle = '#fff3d6';
  ctx.fillText('hold ↑ to launch · SHIFT + steer drifts · SPACE uses items', W / 2, H * 0.46 + 42);
}

function drawTitle() {
  const pw = Math.min(760, W * 0.86), ph = 252;
  const x = W / 2 - pw / 2, y = H * 0.045;
  panel(x, y, pw, ph, 0.58);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 66px system-ui, sans-serif';
  ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(24,17,52,0.8)';
  ctx.strokeText('LANTERN BAY GP', W / 2, y + 80);
  ctx.fillText('LANTERN BAY GP', W / 2, y + 80);
  ctx.fillStyle = '#fff3d6';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText('Eight karts. Three laps. One sunset harbour.', W / 2, y + 120);
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,243,214,0.88)';
  ctx.fillText('← → / A D steer · ↑ / W accelerate · ↓ / S brake', W / 2, y + 158);
  ctx.fillText('SHIFT + steer = drift (release for boost) · SPACE = item', W / 2, y + 184);
  ctx.fillText('mouse move steers · click uses item · grab the star orbs!', W / 2, y + 210);
  const blink = 0.65 + 0.35 * Math.sin(performance.now() / 280);
  ctx.globalAlpha = shotMode ? 1 : blink;
  ctx.fillStyle = '#7bf1a8';
  ctx.font = '900 27px system-ui, sans-serif';
  ctx.fillText('PRESS ENTER OR CLICK TO RACE', W / 2, y + 242);
  ctx.globalAlpha = 1;
}

function drawFinish() {
  const place = finishOrder.indexOf(player) + 1;
  const pw = Math.min(560, W * 0.8), ph = 430;
  const x = W / 2 - pw / 2, y = H * 0.13;
  panel(x, y, pw, ph, 0.66);
  ctx.textAlign = 'center';
  ctx.fillStyle = place === 1 ? '#ffd166' : '#fff3d6';
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillText(place === 1 ? '🏆 YOU WIN!' : `FINISHED ${ordinal(place).toUpperCase()}`, W / 2, y + 72);
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,243,214,0.9)';
  ctx.fillText(`time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`, W / 2, y + 106);
  // standings: finishers in order, then the rest by distance
  const rest = standings().filter((k) => !k.finished);
  const rows = [...finishOrder, ...rest];
  rows.forEach((kart, i) => {
    const ry = y + 150 + i * 32;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,209,102,0.22)';
      roundRectPath(x + 26, ry - 23, pw - 52, 30, 8); ctx.fill();
    }
    ctx.fillStyle = kart.body;
    ctx.beginPath(); ctx.arc(x + 58, ry - 8, 9, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff3d6';
    ctx.font = '900 20px system-ui, sans-serif';
    ctx.fillText(`${i + 1}.  ${kart.name}`, x + 80, ry);
    ctx.textAlign = 'right';
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,243,214,0.8)';
    ctx.fillText(kart.finished ? formatTime(kart.finishTime) : 'racing…', x + pw - 44, ry);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7bf1a8';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText('PRESS R TO RACE AGAIN', W / 2, y + ph - 22);
}

// ---------------- input ----------------

const keys = new Set();
let mouseSteer = 0, mouseSeen = false, clickItem = false;

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  sound.ensure();
  if (k === 'm') { say(sound.toggleMute() ? 'MUTED' : 'SOUND ON', '', 0.9); return; }
  if (k === 'p' && (state === 'race' || state === 'countdown')) { paused = !paused; return; }
  if (k === 'r' && state !== 'title') { reset(currentSeed); startCountdown(); return; }
  if ((k === 'enter' || k === ' ') && state === 'title') { startCountdown(); return; }
  if (k === 'enter' && state === 'finished') { reset(currentSeed); startCountdown(); return; }
  keys.add(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('pointermove', (e) => {
  mouseSeen = true;
  mouseSteer = clamp((e.clientX / W - 0.5) * 2.6, -1, 1);
});
window.addEventListener('pointerdown', () => {
  sound.ensure();
  if (state === 'title') startCountdown();
  else if (state === 'finished') { /* R / Enter restarts; click does nothing */ }
  else clickItem = true;
});

function readInput() {
  let steer = 0;
  if (keys.has('arrowleft') || keys.has('a')) steer -= 1;
  if (keys.has('arrowright') || keys.has('d')) steer += 1;
  if (steer === 0 && mouseSeen && state === 'race') steer = Math.abs(mouseSteer) > 0.12 ? mouseSteer : 0;
  const input = {
    steer,
    throttle: keys.has('arrowup') || keys.has('w'),
    brake: keys.has('arrowdown') || keys.has('s'),
    drift: keys.has('shift'),
    useItem: keys.has(' ') || clickItem,
  };
  clickItem = false;
  return input;
}

// ---------------- screenshot scenes + self-test ----------------

const params = new URLSearchParams(location.search);
const currentSeed = Number(params.get('seed') || 1);
reset(currentSeed);

function simulate(seconds, pilot = autopilot) {
  const dt = 1 / 60;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    update(dt, state === 'race' ? pilot() : { steer: 0, throttle: true, brake: false, drift: false, useItem: false });
    if (state === 'finished' && seconds > 90) break;
  }
}

function stageShot(name) {
  shotMode = true;
  reset(currentSeed);
  if (name === 'grid') {
    state = 'countdown'; countT = 2.4; titleBanner = true;
    for (const kart of karts) kart.dist -= 1150;   // frame the whole grid + gantry
    player.x = 0;
  } else if (name === 'race') {
    startCountdown(); simulate(3.7);
    simulate(3.6);
    player.boostT = Math.max(player.boostT, 1.4);
    if (!player.item) player.item = 'ink';
    say('TURBO PEPPER!', '', 2);
    simulate(0.4);
  } else if (name === 'drift') {
    startCountdown(); simulate(3.7);
    simulate(41);
    player.shieldT = 6;
    if (!player.item) player.item = 'boost';
    player.drifting = true; player.driftCharge = 0.95;
    player.steerVis = 0.9;
    say('BUBBLE SHIELD!', 'drift charged — release for boost', 2);
    spawnParticles(player, 'smoke', 26);
    simulate(0.25);
    player.drifting = true; player.driftCharge = 0.95; player.steerVis = 0.9;
  } else if (name === 'finish') {
    startCountdown(); simulate(3.7);
    simulate(170);
    if (state !== 'finished') {
      // nudge over the line if the pilot had a bad day, still through update()
      player.dist = TOTAL_LAPS * track.length - 400;
      player.speed = MAX_SPEED * 0.9;
      simulate(2);
    }
    confetti(90);
    simulate(0.7);
  } else {
    titleBanner = true;
  }
  render();
}

function selfTest() {
  const results = {};
  reset(3);
  startCountdown();
  simulate(3.7);
  results.stateAfterCountdown = state;
  const startDist = player.dist;
  simulate(20);
  results.movedForward = player.dist > startDist + 50000;
  results.positionInRange = positionOf(player) >= 1 && positionOf(player) <= 8;
  // item pickup: drive through an orb row
  let gotItem = !!player.item;
  for (let i = 0; i < 40 && !gotItem; i++) { simulate(1); gotItem = !!player.item || player.shieldT > 0 || player.boostT > 0; }
  results.itemSystemWorks = gotItem;
  // lap increments + finish triggers under the autopilot
  simulate(170);
  results.finished = state === 'finished' && player.finished;
  results.finalPlace = finishOrder.indexOf(player) + 1;
  results.bestLapRecorded = player.bestLap !== null && player.bestLap > 5;
  results.raceTime = Math.round(raceTime * 10) / 10;
  results.allKartsMoved = karts.every((k) => k.dist > track.length);
  const pass = results.stateAfterCountdown === 'race' && results.movedForward &&
    results.positionInRange && results.itemSystemWorks && results.finished &&
    results.bestLapRecorded && results.allKartsMoved;
  const pre = document.createElement('pre');
  pre.id = 'test-results';
  pre.textContent = JSON.stringify({ pass, ...results });
  document.body.appendChild(pre);
  document.title = pass ? 'TEST PASS' : 'TEST FAIL';
  return results;
}

window.__LANTERN__ = {
  get state() { return state; },
  get player() { return player; },
  get karts() { return karts; },
  get track() { return track; },
  positionOf, simulate, stageShot, selfTest, reset,
};

if (params.has('shot')) {
  stageShot(params.get('shot'));
} else if (params.has('test')) {
  selfTest();
  render();
}

// ---------------- main loop ----------------

let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (shotMode) { render(); return; }
  if (!paused && state !== 'title') {
    const steps = Math.max(1, Math.round(dt / (1 / 120)));
    const sub = dt / steps;
    for (let i = 0; i < steps; i++) update(sub, readInput());
  } else if (state === 'title') {
    // gentle idle sway behind the title
    skyOffset += dt * 0.004;
    messageT = Math.max(0, messageT - dt);
  }
  render();
}
requestAnimationFrame(frame);
