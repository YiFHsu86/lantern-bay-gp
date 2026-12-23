// Lantern Bay GP — Math, Spline, and Formatting Utilities
(function (global) {
  'use strict';

  const LGP = (global.LanternGP = global.LanternGP || {});

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function angleDiff(from, to) {
    return normalizeAngle(to - from);
  }

  function distSq(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return dx * dx + dy * dy;
  }

  function dist(x1, y1, x2, y2) {
    return Math.hypot(x2 - x1, y2 - y1);
  }

  // Deterministic PRNG (Mulberry32) for consistent coastal scenery layout
  function createRng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Closed Catmull-Rom spline point evaluation
  function catmullRomPoint(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    const x =
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
    const y =
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
    const w =
      0.5 *
      (2 * (p1.w || 115) +
        (-(p0.w || 115) + (p2.w || 115)) * t +
        (2 * (p0.w || 115) - 5 * (p1.w || 115) + 4 * (p2.w || 115) - (p3.w || 115)) * t2 +
        (-(p0.w || 115) + 3 * (p1.w || 115) - 3 * (p2.w || 115) + (p3.w || 115)) * t3);
    return { x, y, w };
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '--:--.---';
    const totalMs = Math.floor(seconds * 1000);
    const mins = Math.floor(totalMs / 60000);
    const secs = Math.floor((totalMs % 60000) / 1000);
    const ms = totalMs % 1000;
    return (
      String(mins).padStart(2, '0') +
      ':' +
      String(secs).padStart(2, '0') +
      '.' +
      String(ms).padStart(3, '0')
    );
  }

  function ordinal(rank) {
    const mod100 = rank % 100;
    if (mod100 >= 11 && mod100 <= 13) return rank + 'th';
    switch (rank % 10) {
      case 1:
        return rank + 'st';
      case 2:
        return rank + 'nd';
      case 3:
        return rank + 'rd';
      default:
        return rank + 'th';
    }
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  LGP.utils = {
    clamp,
    lerp,
    normalizeAngle,
    angleDiff,
    distSq,
    dist,
    createRng,
    catmullRomPoint,
    formatTime,
    ordinal,
    roundRectPath,
  };
})(window);
