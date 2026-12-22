// Every picture in Lantern Bay GP is drawn in code at load: kart bodies in
// eight liveries, lantern poles, palms, rocks, banners and grandstands are
// pre-rendered to offscreen canvases once, then blitted by the renderer.
// No image files, no fonts, no network.

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// A kart seen from behind: fat rear tyres, spoiler, seat, helmet with a
// centre stripe, twin exhausts and a number plate. `body`/`trim` are the
// livery colours; the driver suit picks up the trim.
export function makeKartSprite(body, trim, number) {
  const [c, ctx] = canvas(260, 200);
  const cx = 130;
  // ground shadow
  ctx.fillStyle = 'rgba(10,8,24,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, 182, 104, 15, 0, 0, Math.PI * 2); ctx.fill();
  // rear tyres
  for (const side of [-1, 1]) {
    const x = cx + side * 88;
    ctx.fillStyle = '#15151d';
    roundRect(ctx, x - 30, 104, 60, 78, 16); ctx.fill();
    ctx.fillStyle = '#262633';
    roundRect(ctx, x - 30, 104, 60, 20, 10); ctx.fill();
    ctx.fillStyle = '#3d3d52';
    for (let i = 0; i < 4; i++) ctx.fillRect(x - 26, 126 + i * 14, 52, 5);
    ctx.fillStyle = trim;
    ctx.beginPath(); ctx.arc(x, 146, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f4f1e6';
    ctx.beginPath(); ctx.arc(x, 146, 6, 0, Math.PI * 2); ctx.fill();
  }
  // chassis / rear bodywork
  const grad = ctx.createLinearGradient(0, 84, 0, 178);
  grad.addColorStop(0, body); grad.addColorStop(1, shade(body, -46));
  ctx.fillStyle = grad;
  roundRect(ctx, cx - 82, 96, 164, 76, 26); ctx.fill();
  ctx.fillStyle = trim;
  roundRect(ctx, cx - 82, 150, 164, 12, 6); ctx.fill();
  // side pods
  for (const side of [-1, 1]) {
    ctx.fillStyle = shade(body, -22);
    roundRect(ctx, cx + side * 96 - 20, 122, 40, 44, 12); ctx.fill();
  }
  // exhausts
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#8b93a7';
    roundRect(ctx, cx + side * 34 - 11, 158, 22, 18, 5); ctx.fill();
    ctx.fillStyle = '#20202c';
    ctx.beginPath(); ctx.ellipse(cx + side * 34, 168, 7.5, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  }
  // number plate
  ctx.fillStyle = '#fff8e7';
  roundRect(ctx, cx - 27, 116, 54, 40, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(20,16,40,0.35)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#23203a';
  ctx.font = '900 32px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(number), cx, 138);
  // seat + driver torso
  ctx.fillStyle = '#2a2742';
  roundRect(ctx, cx - 40, 58, 80, 58, 18); ctx.fill();
  ctx.fillStyle = trim;
  roundRect(ctx, cx - 33, 66, 66, 46, 16); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(cx - 6, 66, 12, 46);
  // arms to the wheel
  ctx.strokeStyle = trim; ctx.lineWidth = 15; ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(cx + side * 30, 78); ctx.lineTo(cx + side * 48, 58); ctx.stroke();
  }
  // steering wheel
  ctx.strokeStyle = '#1b1a28'; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.ellipse(cx, 56, 30, 13, 0, 0, Math.PI * 2); ctx.stroke();
  // helmet
  const hg = ctx.createRadialGradient(cx - 14, 16, 6, cx, 38, 44);
  hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.35, body); hg.addColorStop(1, shade(body, -40));
  ctx.fillStyle = hg;
  ctx.beginPath(); ctx.arc(cx, 40, 35, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = trim;
  ctx.beginPath(); ctx.ellipse(cx, 40, 11, 35, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(18,20,38,0.9)';
  roundRect(ctx, cx - 30, 44, 60, 12, 6); ctx.fill();   // visor band, seen from behind-low
  // spoiler on struts
  ctx.fillStyle = '#23203a';
  ctx.fillRect(cx - 58, 66, 9, 34); ctx.fillRect(cx + 49, 66, 9, 34);
  const sg = ctx.createLinearGradient(0, 44, 0, 72);
  sg.addColorStop(0, shade(body, 26)); sg.addColorStop(1, shade(body, -18));
  ctx.fillStyle = sg;
  roundRect(ctx, cx - 96, 44, 192, 24, 10); ctx.fill();
  ctx.fillStyle = trim;
  ctx.fillRect(cx - 96, 60, 192, 7);
  for (const side of [-1, 1]) {
    ctx.fillStyle = shade(body, -30);
    roundRect(ctx, cx + side * 96 - 7, 38, 14, 36, 5); ctx.fill();
  }
  return c;
}

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp255((n >> 16) + amt), g = clamp255(((n >> 8) & 255) + amt), b = clamp255((n & 255) + amt);
  return `rgb(${r},${g},${b})`;
}
function clamp255(v) { return Math.max(0, Math.min(255, v)); }

function makeLantern() {
  const [c, ctx] = canvas(90, 260);
  ctx.fillStyle = 'rgba(10,8,24,0.30)';
  ctx.beginPath(); ctx.ellipse(45, 252, 26, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2c2a44';
  ctx.fillRect(41, 60, 8, 192);
  ctx.fillRect(28, 246, 34, 8);
  // curved arm + hanging paper lantern, lit warm against the dusk
  ctx.strokeStyle = '#2c2a44'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(45, 64); ctx.quadraticCurveTo(45, 34, 72, 36); ctx.stroke();
  ctx.strokeStyle = '#17152a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(72, 36); ctx.lineTo(72, 52); ctx.stroke();
  const glow = ctx.createRadialGradient(72, 76, 4, 72, 76, 44);
  glow.addColorStop(0, 'rgba(255,196,86,0.85)');
  glow.addColorStop(0.45, 'rgba(255,140,66,0.35)');
  glow.addColorStop(1, 'rgba(255,120,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(72, 76, 44, 0, Math.PI * 2); ctx.fill();
  const body = ctx.createLinearGradient(0, 50, 0, 104);
  body.addColorStop(0, '#ffd98a'); body.addColorStop(0.5, '#ffab4a'); body.addColorStop(1, '#f2762e');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(72, 77, 21, 27, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(146,64,20,0.55)'; ctx.lineWidth = 2;
  for (const dx of [-14, -7, 0, 7, 14]) {
    ctx.beginPath(); ctx.ellipse(72, 77, Math.abs(dx) + 2, 27, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = '#8a3b16';
  ctx.fillRect(62, 48, 20, 6); ctx.fillRect(62, 100, 20, 6);
  ctx.strokeStyle = '#d94f30'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(72, 106); ctx.lineTo(72, 124); ctx.stroke();
  return c;
}

function makePalm() {
  const [c, ctx] = canvas(220, 280);
  ctx.fillStyle = 'rgba(10,8,24,0.28)';
  ctx.beginPath(); ctx.ellipse(112, 270, 52, 9, 0, 0, Math.PI * 2); ctx.fill();
  // leaning trunk
  ctx.strokeStyle = '#6b4a33'; ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    ctx.lineWidth = 17 - i * 1.6;
    ctx.beginPath();
    ctx.moveTo(96 + i * 5, 272 - i * 26);
    ctx.lineTo(96 + (i + 1) * 5, 272 - (i + 1) * 26);
    ctx.stroke();
  }
  const tx = 96 + 7 * 5, ty = 272 - 7 * 26;
  // fronds
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI * (0.08 + i * 0.105);
    const len = 86 + (i % 3) * 14;
    const ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len + 34;
    ctx.strokeStyle = i % 2 ? '#1e7a5a' : '#27a06e';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(tx + Math.cos(a) * len * 0.6, ty + Math.sin(a) * len * 0.6 - 16, ex, ey);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#35c184';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(tx + Math.cos(a) * len * 0.6, ty + Math.sin(a) * len * 0.6 - 20, ex, ey - 5);
    ctx.stroke();
  }
  ctx.fillStyle = '#8a5a2b';
  for (const [dx, dy] of [[-10, 8], [8, 10], [0, 16]]) {
    ctx.beginPath(); ctx.arc(tx + dx, ty + dy, 9, 0, Math.PI * 2); ctx.fill();
  }
  return c;
}

function makeRock() {
  const [c, ctx] = canvas(180, 120);
  ctx.fillStyle = 'rgba(10,8,24,0.30)';
  ctx.beginPath(); ctx.ellipse(90, 110, 76, 10, 0, 0, Math.PI * 2); ctx.fill();
  const facets = [
    ['#5a5f7d', [[14, 108], [38, 52], [78, 30], [96, 108]]],
    ['#767da3', [[78, 30], [122, 44], [140, 108], [96, 108]]],
    ['#494e6b', [[122, 44], [164, 78], [168, 108], [140, 108]]],
    ['#8d94ba', [[38, 52], [64, 22], [78, 30]]],
  ];
  for (const [fill, pts] of facets) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,190,120,0.35)';
  ctx.beginPath(); ctx.moveTo(64, 22); ctx.lineTo(78, 30); ctx.lineTo(96, 108); ctx.lineTo(84, 108); ctx.closePath(); ctx.fill();
  return c;
}

function makeBanner() {
  const [c, ctx] = canvas(70, 250);
  ctx.fillStyle = '#2c2a44';
  ctx.fillRect(31, 30, 8, 220);
  ctx.beginPath(); ctx.arc(35, 24, 10, 0, Math.PI * 2); ctx.fillStyle = '#ffb84d'; ctx.fill();
  // vertical festival banner
  const g = ctx.createLinearGradient(0, 40, 0, 190);
  g.addColorStop(0, '#ff5d73'); g.addColorStop(1, '#c92a4b');
  ctx.fillStyle = g;
  roundRect(ctx, 8, 40, 54, 150, 8); ctx.fill();
  ctx.fillStyle = '#ffe9b8';
  ctx.beginPath(); ctx.arc(35, 84, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c92a4b';
  ctx.beginPath(); ctx.arc(35, 84, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff3d6';
  for (let i = 0; i < 3; i++) ctx.fillRect(20, 118 + i * 20, 30, 7);
  return c;
}

function makeStand() {
  const [c, ctx] = canvas(340, 230);
  ctx.fillStyle = 'rgba(10,8,24,0.30)';
  ctx.beginPath(); ctx.ellipse(170, 220, 160, 12, 0, 0, Math.PI * 2); ctx.fill();
  // tiered seating with a confetti crowd
  const rows = ['#3a3663', '#443f73', '#4e4884', '#585294'];
  for (let r = 0; r < 4; r++) {
    ctx.fillStyle = rows[r];
    ctx.fillRect(14 + r * 8, 118 + r * 24, 312 - r * 16, 26);
  }
  const crowd = ['#ffd166', '#ff8fa3', '#8ecae6', '#f4f1e6', '#90e0a8', '#ffb4a2'];
  let s = 12345;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let r = 0; r < 4; r++) {
    for (let x = 26 + r * 8; x < 316 - r * 8; x += 13) {
      ctx.fillStyle = crowd[Math.floor(rnd() * crowd.length)];
      ctx.beginPath(); ctx.arc(x + rnd() * 5, 126 + r * 24 + rnd() * 5, 4.6, 0, Math.PI * 2); ctx.fill();
    }
  }
  // roof on posts + sign band
  ctx.fillStyle = '#2c2a44';
  ctx.fillRect(30, 44, 9, 78); ctx.fillRect(301, 44, 9, 78);
  const roof = ctx.createLinearGradient(0, 18, 0, 52);
  roof.addColorStop(0, '#ff7a59'); roof.addColorStop(1, '#d94f30');
  ctx.fillStyle = roof;
  ctx.beginPath();
  ctx.moveTo(2, 52); ctx.lineTo(38, 18); ctx.lineTo(302, 18); ctx.lineTo(338, 52); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff3d6';
  ctx.font = '900 25px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('LANTERN BAY', 170, 40);
  return c;
}

export function makeScenery() {
  return {
    lantern: makeLantern(),
    palm: makePalm(),
    rock: makeRock(),
    banner: makeBanner(),
    stand: makeStand(),
  };
}

// World-width of each scenery sprite, in road half-widths, for projection.
export const SCENERY_W = { lantern: 0.34, palm: 0.95, rock: 0.85, banner: 0.30, stand: 2.5 };
