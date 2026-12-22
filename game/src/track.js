// Lantern Bay circuit: a sunset harbour loop built from road segments.
// Each segment carries a curve value and a height; the renderer projects
// them pseudo-3D style while the race logic works in "distance along track"
// units, so laps, positions and pickups are simple arithmetic.

export const SEG_LEN = 200;          // world units per segment
export const RUMBLE = 3;             // segments per rumble-strip band
export const ROAD_W = 2150;          // half-width of the road in world units
export const LANES = 3;
export const DRAW_DIST = 150;        // segments drawn ahead
export const CAM_H = 1180;           // camera height above the road
export const CAM_DEPTH = 0.86;       // 1 / tan(fov/2), roughly
export const PLAYER_Z = CAM_H * CAM_DEPTH;
export const MAX_SPEED = SEG_LEN * 62;      // 12,400 units/s flat out
export const TOTAL_LAPS = 3;

// Deterministic little RNG so ?seed= screenshots and tests are reproducible.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

const CURVE = { none: 0, easy: 2, medium: 4, hard: 6 };
const HILL = { none: 0, low: 22, medium: 42, high: 66 };

// The lap, section by section: [enter, hold, leave, curve, hill].
// It reads as: harbour straight, lantern sweepers, the climb past the
// cranes, a downhill hairpin, the boardwalk esses, then home.
const SECTIONS = [
  [25, 25, 25, CURVE.none, HILL.none],       // start/finish straight
  [30, 30, 30, CURVE.easy, HILL.low],        // gentle right past the moorings
  [25, 25, 25, -CURVE.medium, HILL.none],    // left sweeper
  [20, 20, 20, CURVE.none, HILL.medium],     // climb
  [30, 30, 30, CURVE.medium, HILL.low],      // right over the crest
  [25, 25, 25, -CURVE.hard, -HILL.medium],   // downhill hairpin (left)
  [20, 20, 20, CURVE.none, HILL.none],       // short chute
  [28, 28, 28, CURVE.hard, HILL.low],        // boardwalk right
  [28, 28, 28, -CURVE.hard, HILL.none],      // boardwalk left (esses)
  [25, 25, 25, CURVE.easy, HILL.high],       // climb to the lighthouse
  [30, 30, 30, -CURVE.medium, -HILL.high],   // swooping descent
  [25, 25, 25, CURVE.medium, -HILL.low],     // final right, easing down
  [30, 30, 30, CURVE.none, -(HILL.low + HILL.medium)], // long settle onto the start straight
];

function lastY(segments) {
  return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
}

function addSegment(segments, curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    p1: { world: { y: lastY(segments), z: n * SEG_LEN }, camera: {}, screen: {} },
    p2: { world: { y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
    sprites: [],        // roadside scenery: { kind, offset, scale }
    orbs: [],           // item pickups: { lane, taken, respawnAt }
    pad: 0,             // boost pad lane (-1/0/1) or 99 for none
    karts: [],          // filled per frame by the renderer
    fog: 0,
    clip: 0,
    looped: false,
    color: Math.floor(n / RUMBLE) % 2,
  });
}

function addRoad(segments, enter, hold, leave, curve, y) {
  const startY = lastY(segments);
  const endY = startY + y * SEG_LEN;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++) {
    addSegment(segments, curve * (n / enter), startY + (endY - startY) * easeInOut(n / total));
  }
  for (let n = 0; n < hold; n++) {
    addSegment(segments, curve, startY + (endY - startY) * easeInOut((enter + n) / total));
  }
  for (let n = 0; n < leave; n++) {
    addSegment(segments, curve * (1 - n / leave), startY + (endY - startY) * easeInOut((enter + hold + n) / total));
  }
}

function easeInOut(t) { return t * t * (3 - 2 * t); }

// Item-orb rows and boost pads sit at hand-picked spots: after corners
// (a reward for a clean exit) and down the straights (a reason to fight
// for the racing line). Lanes are -0.62 / 0 / 0.62 of the half-width.
const ORB_ROWS = [70, 150, 235, 320, 405, 490, 575, 660, 745, 825];
const PAD_SPOTS = [105, 275, 445, 615, 780];

export function buildTrack(seed = 1) {
  const rng = makeRng(seed * 7919 + 13);
  const segments = [];
  for (const [enter, hold, leave, curve, hill] of SECTIONS) {
    addRoad(segments, enter, hold, leave, curve, hill);
  }
  // Close the loop smoothly back to the start height.
  const drop = lastY(segments);
  const closing = 24;
  for (let n = 0; n < closing; n++) {
    addSegment(segments, 0,
      drop * (1 - easeInOut((n + 1) / closing)));
  }

  const total = segments.length;
  for (let i = 0; i < total; i++) {
    const seg = segments[i];
    // Lantern poles line the whole bay road, alternating sides.
    if (i % 6 === 0) seg.sprites.push({ kind: 'lantern', offset: -1.55, scale: 1 });
    if (i % 6 === 3) seg.sprites.push({ kind: 'lantern', offset: 1.55, scale: 1 });
    // Palms and rocks scattered beyond the kerbs.
    if (i % 11 === 5) seg.sprites.push({ kind: 'palm', offset: (rng() < 0.5 ? -1 : 1) * (2.1 + rng() * 1.6), scale: 0.9 + rng() * 0.7 });
    if (i % 17 === 9) seg.sprites.push({ kind: 'rock', offset: (rng() < 0.5 ? -1 : 1) * (1.9 + rng() * 2.2), scale: 0.7 + rng() * 0.9 });
    if (i % 23 === 14) seg.sprites.push({ kind: 'banner', offset: (i % 46 === 14 ? -2.4 : 2.4), scale: 1 });
    // Grandstands and flags around the start/finish straight.
    if (i >= 2 && i <= 26 && i % 8 === 2) {
      seg.sprites.push({ kind: 'stand', offset: -3.4, scale: 1.25 });
      seg.sprites.push({ kind: 'stand', offset: 3.4, scale: 1.25 });
    }
    seg.pad = 99;
  }
  for (const at of ORB_ROWS) {
    const seg = segments[at % total];
    for (const lane of [-0.62, 0, 0.62]) seg.orbs.push({ lane, taken: false, respawnAt: 0 });
  }
  PAD_SPOTS.forEach((at, i) => { segments[at % total].pad = [-0.55, 0.55, 0, -0.55, 0.55][i]; });

  return {
    segments,
    count: total,
    length: total * SEG_LEN,
    findSegment(z) {
      const wrapped = ((z % this.length) + this.length) % this.length;
      return segments[Math.floor(wrapped / SEG_LEN) % total];
    },
    // A top-down outline for the minimap: integrate heading from curvature.
    outline: buildOutline(segments),
  };
}

function buildOutline(segments) {
  // Integrate heading from curvature, with a constant correction so the
  // loop turns exactly once, then spread the endpoint error over the lap
  // so the outline closes — a stylised circuit map, not a survey.
  const pts = [];
  const factor = 0.011;
  let curveSum = 0;
  for (const seg of segments) curveSum += seg.curve;
  const correction = (-Math.PI * 2 - curveSum * factor) / segments.length;
  let x = 0, y = 0, heading = -Math.PI / 2;
  for (const seg of segments) {
    pts.push({ x, y });
    heading += seg.curve * factor + correction;
    x += Math.cos(heading) * 10;
    y += Math.sin(heading) * 10;
  }
  pts.forEach((p, i) => {
    const t = i / pts.length;
    p.x -= x * t;
    p.y -= y * t;
  });
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const scale = 1 / Math.max(maxX - minX, maxY - minY);
  return pts.map((p) => ({ x: (p.x - minX) * scale, y: (p.y - minY) * scale }));
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const overlap = (x1, w1, x2, w2, pct = 1) => {
  const half = pct / 2;
  return !(x1 + w1 * half < x2 - w2 * half || x1 - w1 * half > x2 + w2 * half);
};
