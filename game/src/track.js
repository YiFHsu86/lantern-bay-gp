// Lantern Bay GP — Coastal Circuit Geometry, Surface Detection, & Pre-rendered Track Map
(function (global) {
  'use strict';

  const LGP = (global.LanternGP = global.LanternGP || {});
  const { clamp, distSq, catmullRomPoint, createRng } = LGP.utils;

  // World dimensions for Lantern Bay Island
  const WORLD_W = 3400;
  const WORLD_H = 2400;

  // Hand-crafted clockwise closed circuit control points (x, y, halfWidth)
  // Designed for smooth high-speed flow, drift hairpins, lighthouse chicane, and wide overtaking straight
  const CONTROL_POINTS = [
    { x: 1180, y: 1860, w: 122 }, // Start/Finish Straight (heading right -> east)
    { x: 1620, y: 1875, w: 122 }, // Lantern Promenade
    { x: 2080, y: 1860, w: 120 }, // Harbor Entry
    { x: 2520, y: 1790, w: 118 }, // T1 Bay Sweeper entry
    { x: 2820, y: 1550, w: 116 }, // T1 Apex
    { x: 2870, y: 1200, w: 114 }, // Eastern Boardwalk
    { x: 2660, y: 880, w: 112 },  // T2 Pier Turn
    { x: 2310, y: 740, w: 114 },  // Pier Hairpin approach
    { x: 2030, y: 920, w: 112 },  // Inner Bay Dip
    { x: 1760, y: 1030, w: 110 }, // Cove Apex
    { x: 1470, y: 850, w: 112 },  // Lighthouse Climb
    { x: 1220, y: 580, w: 115 },  // T5 Lighthouse Bend
    { x: 840, y: 540, w: 118 },   // Cliffside Straight
    { x: 540, y: 750, w: 118 },   // Sunset Cliff Sweeper
    { x: 470, y: 1120, w: 116 },  // West Coast Curve
    { x: 650, y: 1450, w: 116 },  // Harbor S-Bend 1
    { x: 570, y: 1740, w: 118 },  // Harbor S-Bend 2
    { x: 820, y: 1880, w: 122 },  // Final Corner onto Start Straight
  ];

  class Track {
    constructor() {
      this.worldWidth = WORLD_W;
      this.worldHeight = WORLD_H;
      this.points = [];
      this.totalLength = 0;
      this.boostPads = [];
      this.itemBoxSpawns = [];
      this.lanternPosts = [];
      this.trees = [];
      this.boats = [];
      this.lighthouse = { x: 1090, y: 800 };
      this.offscreen = null;

      this._buildSpline();
      this._buildTrackFeatures();
      this._buildScenery();
      this._prerenderTrack();
    }

    _buildSpline() {
      const n = CONTROL_POINTS.length;
      const samplesPerSeg = 28;
      const raw = [];
      for (let i = 0; i < n; i++) {
        const p0 = CONTROL_POINTS[(i - 1 + n) % n];
        const p1 = CONTROL_POINTS[i];
        const p2 = CONTROL_POINTS[(i + 1) % n];
        const p3 = CONTROL_POINTS[(i + 2) % n];
        for (let j = 0; j < samplesPerSeg; j++) {
          const t = j / samplesPerSeg;
          raw.push(catmullRomPoint(p0, p1, p2, p3, t));
        }
      }

      const count = raw.length;
      let acc = 0;
      for (let i = 0; i < count; i++) {
        const prev = raw[(i - 1 + count) % count];
        const curr = raw[i];
        const next = raw[(i + 1) % count];
        const dx = next.x - prev.x;
        const dy = next.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const tx = dx / len;
        const ty = dy / len;
        // Right-hand normal
        const nx = -ty;
        const ny = tx;
        if (i > 0) {
          acc += Math.hypot(curr.x - raw[i - 1].x, curr.y - raw[i - 1].y);
        }
        // Curvature estimate for AI and visual hints
        const v1x = curr.x - prev.x;
        const v1y = curr.y - prev.y;
        const v2x = next.x - curr.x;
        const v2y = next.y - curr.y;
        const cross = v1x * v2y - v1y * v2x;
        const curv = cross / (Math.pow(Math.hypot(v1x, v1y) || 1, 3) + 0.0001);

        this.points.push({
          idx: i,
          x: curr.x,
          y: curr.y,
          halfWidth: curr.w,
          barrierWidth: curr.w + 80,
          tx,
          ty,
          nx,
          ny,
          angle: Math.atan2(ty, tx),
          s: acc,
          curvature: curv,
        });
      }
      const last = this.points[count - 1];
      const first = this.points[0];
      this.totalLength = acc + Math.hypot(first.x - last.x, first.y - last.y);
      for (let i = 0; i < count; i++) {
        this.points[i].t = this.points[i].s / this.totalLength;
      }
    }

    getPointByIndex(idx) {
      const n = this.points.length;
      return this.points[((idx % n) + n) % n];
    }

    getPointAtT(t) {
      const norm = ((t % 1) + 1) % 1;
      const f = norm * this.points.length;
      const i0 = Math.floor(f) % this.points.length;
      const i1 = (i0 + 1) % this.points.length;
      const frac = f - Math.floor(f);
      const a = this.points[i0];
      const b = this.points[i1];
      return {
        x: a.x + (b.x - a.x) * frac,
        y: a.y + (b.y - a.y) * frac,
        tx: a.tx + (b.tx - a.tx) * frac,
        ty: a.ty + (b.ty - a.ty) * frac,
        nx: a.nx + (b.nx - a.nx) * frac,
        ny: a.ny + (b.ny - a.ny) * frac,
        angle: a.angle,
        halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * frac,
        barrierWidth: a.barrierWidth,
        t: norm,
        idx: i0,
      };
    }

    // Starting grid: 2 columns x 4 rows behind start line (t = 0)
    getGridSlot(slotIndex) {
      // slotIndex 0..7 (0 = pole position front-left, 7 = back-right; player starts at slot 5 or 7? Let's put player at slot 5 so player can see karts ahead and overtake!)
      const row = Math.floor(slotIndex / 2);
      const col = slotIndex % 2;
      const backSteps = 5 + row * 4;
      const pt = this.getPointByIndex(this.points.length - backSteps);
      const lateral = (col === 0 ? -1 : 1) * 44;
      return {
        x: pt.x + pt.nx * lateral,
        y: pt.y + pt.ny * lateral,
        angle: pt.angle,
        trackIdx: pt.idx,
      };
    }

    projectPoint(x, y, hintIdx) {
      const n = this.points.length;
      let bestIdx = 0;
      let bestD2 = Infinity;

      if (typeof hintIdx === 'number' && hintIdx >= 0) {
        const window = 34;
        for (let offset = -window; offset <= window; offset++) {
          const i = ((hintIdx + offset) % n + n) % n;
          const p = this.points[i];
          const d2 = distSq(x, y, p.x, p.y);
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = i;
          }
        }
      }

      // Fallback full scan if far from hint
      if (bestD2 > 280 * 280) {
        bestD2 = Infinity;
        for (let i = 0; i < n; i++) {
          const p = this.points[i];
          const d2 = distSq(x, y, p.x, p.y);
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = i;
          }
        }
      }

      const pt = this.points[bestIdx];
      const dx = x - pt.x;
      const dy = y - pt.y;
      const lateral = dx * pt.nx + dy * pt.ny;
      const absLat = Math.abs(lateral);

      let surface = 'road';
      if (absLat > pt.barrierWidth) {
        surface = 'wall';
      } else if (absLat > pt.halfWidth + 14) {
        surface = 'offroad';
      } else if (absLat > pt.halfWidth - 4) {
        surface = 'kerb';
      }

      return {
        idx: bestIdx,
        pt,
        t: pt.t,
        s: pt.s,
        lateral,
        absLat,
        surface,
      };
    }

    _buildTrackFeatures() {
      // 6 Boost pads placed at strategic exits & straights
      const boostSpecs = [
        { t: 0.08, lateral: -34 },
        { t: 0.25, lateral: 28 },
        { t: 0.43, lateral: -25 },
        { t: 0.61, lateral: 0 },
        { t: 0.77, lateral: -30 },
        { t: 0.93, lateral: 24 },
      ];
      for (const spec of boostSpecs) {
        const pt = this.getPointAtT(spec.t);
        this.boostPads.push({
          x: pt.x + pt.nx * spec.lateral,
          y: pt.y + pt.ny * spec.lateral,
          angle: pt.angle,
          radius: 34,
          t: spec.t,
        });
      }

      // 4 Rows of 4 item boxes evenly spaced around the circuit
      const itemRows = [0.14, 0.37, 0.66, 0.87];
      let id = 0;
      for (const rowT of itemRows) {
        const pt = this.getPointAtT(rowT);
        const offsets = [-63, -21, 21, 63];
        for (const lat of offsets) {
          this.itemBoxSpawns.push({
            id: id++,
            x: pt.x + pt.nx * lat,
            y: pt.y + pt.ny * lat,
            t: rowT,
          });
        }
      }
    }

    _buildScenery() {
      const rng = createRng(20261224);

      // Lantern posts along both edges of the track
      const step = 14;
      for (let i = 0; i < this.points.length; i += step) {
        const pt = this.points[i];
        const side = (i / step) % 2 === 0 ? 1 : -1;
        const distOut = pt.halfWidth + 46;
        this.lanternPosts.push({
          x: pt.x + pt.nx * side * distOut,
          y: pt.y + pt.ny * side * distOut,
          phase: rng() * Math.PI * 2,
          color: i % (step * 3) === 0 ? '#ff6b6b' : '#ffd166',
        });
      }

      // Trees & coastal foliage (avoiding track corridor and ocean border)
      for (let attempt = 0; attempt < 260; attempt++) {
        const x = 220 + rng() * (WORLD_W - 440);
        const y = 220 + rng() * (WORLD_H - 440);
        const proj = this.projectPoint(x, y);
        if (proj.absLat < proj.pt.barrierWidth + 45) continue;
        // Keep inside island oval
        const nx = (x - WORLD_W * 0.5) / (WORLD_W * 0.44);
        const ny = (y - WORLD_H * 0.5) / (WORLD_H * 0.43);
        if (nx * nx + ny * ny > 0.92) continue;
        // Avoid lighthouse
        if (distSq(x, y, this.lighthouse.x, this.lighthouse.y) < 110 * 110) continue;

        const isSakura = rng() < 0.32;
        this.trees.push({
          x,
          y,
          r: 18 + rng() * 18,
          isSakura,
          shade: rng() * 0.18,
        });
      }

      // Harbor boats bobbing in the surrounding bay water
      const boatCoords = [
        { x: 220, y: 360, angle: 0.4 },
        { x: 3120, y: 420, angle: 2.3 },
        { x: 3160, y: 1960, angle: -2.1 },
        { x: 260, y: 2040, angle: -0.6 },
        { x: 1700, y: 200, angle: 0.1 },
        { x: 1900, y: 2220, angle: 3.0 },
      ];
      boatCoords.forEach((b, idx) => {
        this.boats.push({
          x: b.x,
          y: b.y,
          angle: b.angle,
          phase: idx * 1.1,
          color: idx % 2 === 0 ? '#f8fafc' : '#fde68a',
        });
      });
    }

    _prerenderTrack() {
      const canvas = global.document.createElement('canvas');
      canvas.width = WORLD_W;
      canvas.height = WORLD_H;
      const ctx = canvas.getContext('2d');

      // 1. Deep twilight turquoise ocean gradient
      const seaGrad = ctx.createLinearGradient(0, 0, WORLD_W, WORLD_H);
      seaGrad.addColorStop(0, '#0a2540');
      seaGrad.addColorStop(0.5, '#0e3a5c');
      seaGrad.addColorStop(1, '#092038');
      ctx.fillStyle = seaGrad;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);

      // Subtle ocean depth rings
      ctx.save();
      ctx.translate(WORLD_W * 0.5, WORLD_H * 0.5);
      for (let r = 0; r < 3; r++) {
        ctx.beginPath();
        ctx.ellipse(0, 0, WORLD_W * (0.48 - r * 0.025), WORLD_H * (0.47 - r * 0.025), 0, 0, Math.PI * 2);
        ctx.fillStyle = r === 0 ? 'rgba(22, 108, 138, 0.34)' : r === 1 ? 'rgba(34, 148, 174, 0.32)' : 'rgba(122, 212, 224, 0.25)';
        ctx.fill();
      }

      // 2. Sandy coastal island silhouette
      ctx.beginPath();
      ctx.ellipse(0, 20, WORLD_W * 0.435, WORLD_H * 0.425, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#d6be8c';
      ctx.fill();

      // Lush coastal grass interior
      ctx.beginPath();
      ctx.ellipse(0, 10, WORLD_W * 0.415, WORLD_H * 0.402, 0, 0, Math.PI * 2);
      const grassGrad = ctx.createRadialGradient(0, 0, 200, 0, 0, WORLD_W * 0.45);
      grassGrad.addColorStop(0, '#2d6a4f');
      grassGrad.addColorStop(0.65, '#245943');
      grassGrad.addColorStop(1, '#1d4939');
      ctx.fillStyle = grassGrad;
      ctx.fill();
      ctx.restore();

      // Inner decorative cove pond near lighthouse
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(1580, 1420, 320, 175, -0.18, 0, Math.PI * 2);
      ctx.fillStyle = '#d6be8c';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(1580, 1420, 290, 148, -0.18, 0, Math.PI * 2);
      ctx.fillStyle = '#12537a';
      ctx.fill();
      ctx.restore();

      // Helper to trace closed centerline path
      const traceCenter = () => {
        ctx.beginPath();
        for (let i = 0; i < this.points.length; i++) {
          const p = this.points[i];
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
      };

      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // 3. Outer barrier / cliff wall edge
      traceCenter();
      ctx.strokeStyle = '#1b263b';
      ctx.lineWidth = 398;
      ctx.stroke();

      // 4. Off-road sandy/gravel runoff shoulder
      traceCenter();
      ctx.strokeStyle = '#b99c6b';
      ctx.lineWidth = 376;
      ctx.stroke();

      // Subtle darker dirt inner runoff
      traceCenter();
      ctx.strokeStyle = '#9e8458';
      ctx.lineWidth = 320;
      ctx.stroke();

      // 5. Alternating red & warm-cream kerbs along track borders
      traceCenter();
      ctx.strokeStyle = '#f8f0dc';
      ctx.lineWidth = 256;
      ctx.stroke();

      ctx.save();
      traceCenter();
      ctx.setLineDash([26, 26]);
      ctx.strokeStyle = '#d93848';
      ctx.lineWidth = 256;
      ctx.stroke();
      ctx.restore();

      // 6. Main asphalt road surface
      traceCenter();
      ctx.strokeStyle = '#2d3442';
      ctx.lineWidth = 228;
      ctx.stroke();

      // Subtle lighter driving groove
      traceCenter();
      ctx.strokeStyle = '#363f50';
      ctx.lineWidth = 178;
      ctx.stroke();

      // Center dashed lantern-gold lane guide
      ctx.save();
      traceCenter();
      ctx.setLineDash([28, 34]);
      ctx.strokeStyle = 'rgba(255, 214, 112, 0.34)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();

      // 7. Start/Finish checkered strip & grid boxes
      const startPt = this.points[0];
      ctx.save();
      ctx.translate(startPt.x, startPt.y);
      ctx.rotate(startPt.angle);
      const checkerCols = 2;
      const checkerRows = 12;
      const cellW = 14;
      const cellH = (startPt.halfWidth * 2) / checkerRows;
      for (let r = 0; r < checkerRows; r++) {
        for (let c = 0; c < checkerCols; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#111827';
          ctx.fillRect(
            -cellW + c * cellW,
            -startPt.halfWidth + r * cellH,
            cellW,
            cellH + 0.5
          );
        }
      }
      ctx.restore();

      // Starting grid painted brackets for all 8 karts
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 3;
      for (let s = 0; s < 8; s++) {
        const slot = this.getGridSlot(s);
        ctx.save();
        ctx.translate(slot.x, slot.y);
        ctx.rotate(slot.angle);
        ctx.beginPath();
        ctx.moveTo(22, -16);
        ctx.lineTo(28, -16);
        ctx.lineTo(28, 16);
        ctx.lineTo(22, 16);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // 8. Grandstand next to Start/Finish straight
      ctx.save();
      ctx.translate(startPt.x - 10, startPt.y + 225);
      ctx.fillStyle = '#3b2434';
      ctx.fillRect(-160, -28, 320, 56);
      ctx.fillStyle = '#d93848';
      ctx.fillRect(-166, -34, 332, 14);
      // Spectator dots
      const specRng = createRng(9911);
      const specColors = ['#ffd166', '#ff6b9d', '#38bdf8', '#f8fafc', '#fb923c'];
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 24; col++) {
          ctx.fillStyle = specColors[Math.floor(specRng() * specColors.length)];
          ctx.beginPath();
          ctx.arc(-144 + col * 12.5, -10 + row * 12, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 9. Static trees
      for (const tree of this.trees) {
        ctx.save();
        ctx.translate(tree.x, tree.y);
        // Shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.beginPath();
        ctx.arc(6, 7, tree.r, 0, Math.PI * 2);
        ctx.fill();

        // Canopy
        ctx.fillStyle = tree.isSakura ? '#f472b6' : '#1b4332';
        ctx.beginPath();
        ctx.arc(0, 0, tree.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = tree.isSakura ? '#fbcfe8' : '#2d6a4f';
        ctx.beginPath();
        ctx.arc(-tree.r * 0.22, -tree.r * 0.22, tree.r * 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 10. Lighthouse base
      ctx.save();
      ctx.translate(this.lighthouse.x, this.lighthouse.y);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.beginPath();
      ctx.arc(10, 12, 42, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(0, 0, 38, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      this.offscreen = canvas;
    }
  }

  LGP.Track = Track;
})(window);
