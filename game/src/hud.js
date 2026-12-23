// Lantern Bay GP — HUD, Minimap, Countdown, Title Screen, & Finish Results Overlay
(function (global) {
  'use strict';

  const LGP = (global.LanternGP = global.LanternGP || {});
  const { formatTime, ordinal, roundRectPath, clamp } = LGP.utils;

  class HUD {
    constructor(canvas, track) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.track = track;
      this.buttons = [];
      this.banners = [];

      // Precompute minimap transform
      this.mapRect = { x: 1054, y: 18, w: 208, h: 152 };
      this._computeMinimapBounds();
    }

    _computeMinimapBounds() {
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const p of this.track.points) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const pad = 160;
      minX -= pad;
      maxX += pad;
      minY -= pad;
      maxY += pad;
      const scaleX = (this.mapRect.w - 20) / (maxX - minX);
      const scaleY = (this.mapRect.h - 20) / (maxY - minY);
      this.mapScale = Math.min(scaleX, scaleY);
      this.mapMinX = minX;
      this.mapMinY = minY;
      this.mapOffX = this.mapRect.x + (this.mapRect.w - (maxX - minX) * this.mapScale) * 0.5;
      this.mapOffY = this.mapRect.y + (this.mapRect.h - (maxY - minY) * this.mapScale) * 0.5;
    }

    worldToMap(x, y) {
      return {
        x: this.mapOffX + (x - this.mapMinX) * this.mapScale,
        y: this.mapOffY + (y - this.mapMinY) * this.mapScale,
      };
    }

    pushBanner(text, color, duration) {
      this.banners.push({
        text,
        color: color || '#ffd166',
        life: duration || 1.7,
        maxLife: duration || 1.7,
      });
    }

    update(dt) {
      for (let i = this.banners.length - 1; i >= 0; i--) {
        this.banners[i].life -= dt;
        if (this.banners[i].life <= 0) {
          this.banners.splice(i, 1);
        }
      }
    }

    hitTestButton(x, y) {
      for (const b of this.buttons) {
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
          return b.id;
        }
      }
      return null;
    }

    _registerButton(id, x, y, w, h, label, style) {
      this.buttons.push({ id, x, y, w, h });
      const ctx = this.ctx;
      ctx.save();
      roundRectPath(ctx, x, y, w, h, style.radius || 12);
      ctx.fillStyle = style.bg || 'rgba(15, 23, 42, 0.82)';
      ctx.fill();
      ctx.strokeStyle = style.border || 'rgba(255, 209, 102, 0.55)';
      ctx.lineWidth = style.borderWidth || 2;
      ctx.stroke();

      ctx.fillStyle = style.fg || '#ffffff';
      ctx.font = style.font || 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 1);
      ctx.restore();
    }

    render(state) {
      this.buttons = [];
      if (state.mode === 'title') {
        this._renderTitle(state);
        return;
      }

      // Active gameplay HUD (shown in countdown, racing, paused)
      if (state.mode === 'countdown' || state.mode === 'racing' || state.mode === 'paused') {
        this._renderRaceHUD(state);
      }

      if (state.mode === 'countdown') {
        this._renderCountdown(state);
      } else if (state.mode === 'paused') {
        this._renderPauseOverlay(state);
      } else if (state.mode === 'finished') {
        this._renderFinishResults(state);
      }
    }

    _renderTitle(state) {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;

      // Twilight coastal gradient scrim
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(8, 18, 31, 0.62)');
      grad.addColorStop(0.5, 'rgba(8, 18, 31, 0.45)');
      grad.addColorStop(1, 'rgba(8, 18, 31, 0.86)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Decorative lantern glow header
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('COASTAL GRAND PRIX  •  8 KARTS  •  3 LAPS', w * 0.5, 132);

      // Title with warm shadow
      ctx.shadowColor = 'rgba(255, 107, 107, 0.55)';
      ctx.shadowBlur = 24;
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 76px sans-serif';
      ctx.fillText('LANTERN BAY GP', w * 0.5, 212);
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 20px sans-serif';
      ctx.fillText('Drift through glowing harbor curves, fire Paper Rockets, and claim the Bay Cup.', w * 0.5, 256);
      ctx.restore();

      // Prominent PLAY button
      const pulse = Math.sin(state.time * 4) * 2;
      this._registerButton(
        'start',
        w * 0.5 - 145 - pulse * 0.5,
        304 - pulse * 0.5,
        290 + pulse,
        66 + pulse,
        'START RACE  ▶',
        {
          bg: '#e11d48',
          border: '#ffd166',
          borderWidth: 3,
          fg: '#ffffff',
          font: '900 24px sans-serif',
          radius: 16,
        }
      );

      // Controls card
      const cardW = 860;
      const cardH = 196;
      const cardX = (w - cardW) * 0.5;
      const cardY = 414;
      ctx.save();
      roundRectPath(ctx, cardX, cardY, cardW, cardH, 18);
      ctx.fillStyle = 'rgba(10, 22, 38, 0.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.36)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('KEYBOARD CONTROLS', cardX + 34, cardY + 38);
      ctx.fillText('MOUSE CONTROLS', cardX + 468, cardY + 38);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '15px sans-serif';
      const kbLines = [
        'W / ↑           Accelerate     •     S / ↓   Brake / Reverse',
        'A / D or ←/→    Steer Left / Right',
        'SPACE / SHIFT   Hold while turning to DRIFT BOOST',
        'E / X / ENTER   Use Item       •     P Pause   •   M Mute',
      ];
      kbLines.forEach((line, idx) => {
        ctx.fillText(line, cardX + 34, cardY + 72 + idx * 28);
      });

      const msLines = [
        'Hold Left Click   Accelerate & Steer toward cursor',
        'Hold Right Click  Drift while steering for Turbo',
        'Middle Click      Use Item (or click HUD buttons)',
        'Click HUD         Drift / Item / Pause / Mute',
      ];
      msLines.forEach((line, idx) => {
        ctx.fillText(line, cardX + 468, cardY + 72 + idx * 28);
      });
      ctx.restore();

      // Mute button top-right
      this._registerButton('mute', w - 134, 22, 110, 38, state.muted ? 'SOUND: OFF' : 'SOUND: ON', {
        bg: 'rgba(15, 23, 42, 0.78)',
        border: 'rgba(148, 163, 184, 0.45)',
        font: 'bold 13px sans-serif',
        radius: 10,
      });

      // Footer hint
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(203, 213, 225, 0.75)';
      ctx.font = '14px sans-serif';
      ctx.fillText('Press SPACE / ENTER or click START RACE to launch onto the starting grid', w * 0.5, h - 32);
      ctx.restore();
    }

    _renderRaceHUD(state) {
      const ctx = this.ctx;
      const p = state.player;
      const w = this.canvas.width;
      const h = this.canvas.height;

      // 1. Top-Left: Position & Lap Panel
      ctx.save();
      roundRectPath(ctx, 18, 18, 226, 102, 14);
      ctx.fillStyle = 'rgba(10, 22, 38, 0.80)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const rankColor =
        p.rank === 1 ? '#facc15' : p.rank === 2 ? '#e2e8f0' : p.rank === 3 ? '#fb923c' : '#94a3b8';
      ctx.fillStyle = rankColor;
      ctx.font = '900 44px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(ordinal(p.rank), 34, 72);

      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('/ 8', 124, 72);

      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('LAP ' + p.lap + ' / ' + p.totalLaps, 34, 104);

      if (p.lap === p.totalLaps && state.mode === 'racing') {
        ctx.fillStyle = '#ff4757';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText('FINAL LAP', 142, 103);
      }
      ctx.restore();

      // 2. Top-Center: Item Slot & Race Timer
      const slotX = w * 0.5 - 46;
      const slotY = 16;
      ctx.save();
      roundRectPath(ctx, slotX, slotY, 92, 92, 16);
      ctx.fillStyle = 'rgba(10, 22, 38, 0.84)';
      ctx.fill();
      ctx.strokeStyle = p.heldItem ? '#ffd166' : 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = p.heldItem ? 2.5 : 1.5;
      ctx.stroke();

      let displayItem = p.heldItem;
      if (p.rouletteTimer > 0) {
        const keys = ['turbo', 'rocket', 'urchin', 'shield'];
        displayItem = keys[Math.floor(state.time * 16) % keys.length];
      }
      if (displayItem) {
        this._drawItemIcon(ctx, displayItem, slotX + 46, slotY + 40);
        const def = LGP.ITEM_DEFS[displayItem];
        ctx.fillStyle = def.accent;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(def.shortName, slotX + 46, slotY + 80);
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ITEM', slotX + 46, slotY + 50);
      }

      // Race Timer pill below item slot
      roundRectPath(ctx, w * 0.5 - 66, 114, 132, 28, 8);
      ctx.fillStyle = 'rgba(10, 22, 38, 0.78)';
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 15px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(formatTime(state.raceTime), w * 0.5, 133);
      ctx.restore();

      // 3. Top-Right: Minimap
      this._renderMinimap(state.karts, p);

      // 4. Bottom-Left: Interactive Mouse/Action Buttons
      const driftActive = p.isDrifting;
      this._registerButton('drift', 18, h - 66, 108, 48, driftActive ? 'DRIFTING!' : 'DRIFT', {
        bg: driftActive ? 'rgba(249, 115, 22, 0.9)' : 'rgba(15, 23, 42, 0.8)',
        border: driftActive ? '#fef08a' : 'rgba(255, 209, 102, 0.45)',
        font: 'bold 14px sans-serif',
        radius: 12,
      });
      this._registerButton('item', 136, h - 66, 108, 48, p.heldItem ? 'USE ITEM' : 'ITEM [E]', {
        bg: p.heldItem ? 'rgba(225, 29, 72, 0.88)' : 'rgba(15, 23, 42, 0.65)',
        border: p.heldItem ? '#ffd166' : 'rgba(148, 163, 184, 0.35)',
        font: 'bold 14px sans-serif',
        radius: 12,
      });
      this._registerButton('pause', 254, h - 66, 48, 48, 'II', {
        bg: 'rgba(15, 23, 42, 0.78)',
        border: 'rgba(148, 163, 184, 0.4)',
        font: 'bold 15px sans-serif',
        radius: 12,
      });
      this._registerButton('mute', 310, h - 66, 54, 48, state.muted ? 'OFF' : 'SFX', {
        bg: 'rgba(15, 23, 42, 0.78)',
        border: 'rgba(148, 163, 184, 0.4)',
        font: 'bold 12px sans-serif',
        radius: 12,
      });

      // Control hint
      ctx.save();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('WASD/Arrows or Hold Mouse to Steer  •  Space/Right-Click Drift  •  E Item', 18, h - 76);
      ctx.restore();

      // 5. Bottom-Right: Speedometer, Drift Charge Gauge, Off-Road Alert
      ctx.save();
      roundRectPath(ctx, w - 238, h - 116, 220, 98, 14);
      ctx.fillStyle = 'rgba(10, 22, 38, 0.82)';
      ctx.fill();
      ctx.strokeStyle = p.boostTimer > 0 ? '#facc15' : 'rgba(255, 209, 102, 0.4)';
      ctx.lineWidth = p.boostTimer > 0 ? 2.5 : 1.5;
      ctx.stroke();

      const kmh = Math.round(Math.abs(p.speed) * 0.42);
      ctx.fillStyle = p.boostTimer > 0 ? '#facc15' : '#ffffff';
      ctx.font = '900 42px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(String(kmh), w - 88, h - 64);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('KM/H', w - 80, h - 66);

      // Drift charge progress bar
      const barX = w - 220;
      const barY = h - 46;
      const barW = 184;
      const barH = 14;
      roundRectPath(ctx, barX, barY, barW, barH, 7);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
      ctx.fill();

      const chargeRatio = clamp(p.driftCharge / 2.0, 0, 1);
      if (chargeRatio > 0.01) {
        const tierColors = ['#94a3b8', '#38bdf8', '#fb923c', '#facc15'];
        roundRectPath(ctx, barX, barY, barW * chargeRatio, barH, 7);
        ctx.fillStyle = tierColors[p.driftTier];
        ctx.fill();
      }
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(p.boostTimer > 0 ? 'TURBO BOOST!' : 'DRIFT CHARGE', barX, barY - 4);

      // Off-road warning pill
      if (p.isOffroad && p.boostTimer <= 0) {
        roundRectPath(ctx, w - 210, h - 150, 164, 26, 8);
        ctx.fillStyle = 'rgba(217, 119, 6, 0.92)';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('OFF-ROAD SLOWDOWN', w - 128, h - 133);
      }
      ctx.restore();

      // 6. Floating event banners (FINAL LAP, BOOST START, etc.)
      for (let i = 0; i < this.banners.length; i++) {
        const b = this.banners[i];
        const alpha = clamp(b.life / Math.min(0.4, b.maxLife), 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '900 34px sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(8, 18, 31, 0.85)';
        ctx.lineWidth = 6;
        const by = 188 + i * 44;
        ctx.strokeText(b.text, w * 0.5, by);
        ctx.fillStyle = b.color;
        ctx.fillText(b.text, w * 0.5, by);
        ctx.restore();
      }
    }

    _drawItemIcon(ctx, itemType, cx, cy) {
      ctx.save();
      ctx.translate(cx, cy);
      if (itemType === 'turbo') {
        ctx.fillStyle = '#ff9f1c';
        ctx.beginPath();
        ctx.moveTo(0, -20);
        ctx.quadraticCurveTo(16, -4, 10, 16);
        ctx.lineTo(0, 8);
        ctx.lineTo(-10, 16);
        ctx.quadraticCurveTo(-16, -4, 0, -20);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(0, 1, 6, 0, Math.PI * 2);
        ctx.fill();
      } else if (itemType === 'rocket') {
        ctx.rotate(-0.55);
        ctx.fillStyle = '#ff4757';
        ctx.beginPath();
        ctx.moveTo(18, 0);
        ctx.lineTo(-14, -10);
        ctx.lineTo(-8, 0);
        ctx.lineTo(-14, 10);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (itemType === 'urchin') {
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 3;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * 16, Math.sin(a) * 16);
          ctx.stroke();
        }
        ctx.fillStyle = '#6b21a8';
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();
      } else if (itemType === 'shield') {
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 4;
        ctx.fillStyle = 'rgba(16, 185, 129, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    _renderMinimap(karts, player) {
      const ctx = this.ctx;
      const r = this.mapRect;
      ctx.save();
      roundRectPath(ctx, r.x, r.y, r.w, r.h, 14);
      ctx.fillStyle = 'rgba(10, 22, 38, 0.80)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Track loop outline
      ctx.beginPath();
      for (let i = 0; i < this.track.points.length; i += 4) {
        const pt = this.track.points[i];
        const m = this.worldToMap(pt.x, pt.y);
        if (i === 0) ctx.moveTo(m.x, m.y);
        else ctx.lineTo(m.x, m.y);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Start/finish dot
      const s = this.worldToMap(this.track.points[0].x, this.track.points[0].y);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(s.x - 4, s.y - 4, 8, 8);

      // AI dots
      for (const k of karts) {
        if (k.isPlayer) continue;
        const m = this.worldToMap(k.x, k.y);
        ctx.fillStyle = k.bodyColor;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Highlighted Player dot + heading chevron
      if (player) {
        const pm = this.worldToMap(player.x, player.y);
        ctx.save();
        ctx.translate(pm.x, pm.y);
        ctx.rotate(player.angle);
        ctx.fillStyle = '#ffd166';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-5, -5);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-5, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }

    _renderCountdown(state) {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;
      const rem = state.countdownTimer; // 3.4 -> 0

      // Lantern traffic light box (positioned cleanly above starting grid)
      ctx.save();
      roundRectPath(ctx, w * 0.5 - 110, 148, 220, 64, 16);
      ctx.fillStyle = 'rgba(10, 22, 38, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();

      const litCount = rem > 2.4 ? 1 : rem > 1.4 ? 2 : rem > 0.4 ? 3 : 4;
      for (let i = 0; i < 3; i++) {
        const lx = w * 0.5 - 64 + i * 64;
        const ly = 180;
        const isLit = litCount >= i + 1;
        ctx.fillStyle = litCount === 4 ? '#22c55e' : isLit ? '#ff4757' : '#1e293b';
        ctx.beginPath();
        ctx.arc(lx, ly, 17, 0, Math.PI * 2);
        ctx.fill();
        if (isLit) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.beginPath();
          ctx.arc(lx - 5, ly - 5, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const label = rem > 2.4 ? '3' : rem > 1.4 ? '2' : rem > 0.4 ? '1' : 'GO!';
      const color = label === 'GO!' ? '#4ade80' : '#ffd166';
      ctx.font = '900 84px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(8, 18, 31, 0.9)';
      ctx.lineWidth = 9;
      ctx.strokeText(label, w * 0.5, 266);
      ctx.fillStyle = color;
      ctx.fillText(label, w * 0.5, 266);
      ctx.restore();
    }

    _renderPauseOverlay(state) {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;

      ctx.save();
      ctx.fillStyle = 'rgba(8, 18, 31, 0.72)';
      ctx.fillRect(0, 0, w, h);

      roundRectPath(ctx, w * 0.5 - 210, h * 0.5 - 155, 420, 310, 20);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#ffd166';
      ctx.font = '900 40px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', w * 0.5, h * 0.5 - 92);
      ctx.restore();

      this._registerButton('resume', w * 0.5 - 130, h * 0.5 - 45, 260, 52, 'RESUME RACE', {
        bg: '#10b981',
        border: '#a7f3d0',
        font: 'bold 18px sans-serif',
      });
      this._registerButton('restart', w * 0.5 - 130, h * 0.5 + 22, 260, 48, 'RESTART RACE', {
        bg: '#1e293b',
        border: 'rgba(255, 209, 102, 0.5)',
        font: 'bold 16px sans-serif',
      });
      this._registerButton('title', w * 0.5 - 130, h * 0.5 + 84, 260, 44, 'MAIN MENU', {
        bg: '#0f172a',
        border: 'rgba(148, 163, 184, 0.4)',
        font: 'bold 15px sans-serif',
      });
    }

    _renderFinishResults(state) {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;
      const p = state.player;
      const standings = state.standings;

      ctx.save();
      ctx.fillStyle = 'rgba(8, 18, 31, 0.78)';
      ctx.fillRect(0, 0, w, h);

      const panelW = 780;
      const panelH = 584;
      const px = (w - panelW) * 0.5;
      const py = (h - panelH) * 0.5;

      roundRectPath(ctx, px, py, panelW, panelH, 22);
      ctx.fillStyle = 'rgba(12, 24, 42, 0.94)';
      ctx.fill();
      ctx.strokeStyle = p.rank === 1 ? '#facc15' : 'rgba(255, 209, 102, 0.5)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Header banner
      ctx.textAlign = 'center';
      const headline =
        p.rank === 1
          ? '1ST PLACE VICTORY!'
          : p.rank <= 3
          ? ordinal(p.rank).toUpperCase() + ' PLACE PODIUM!'
          : 'RACE FINISHED — ' + ordinal(p.rank).toUpperCase();
      ctx.fillStyle = p.rank === 1 ? '#facc15' : p.rank <= 3 ? '#38bdf8' : '#e2e8f0';
      ctx.font = '900 40px sans-serif';
      ctx.fillText(headline, w * 0.5, py + 58);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 16px sans-serif';
      ctx.fillText(
        'TOTAL: ' +
          formatTime(p.finishTime) +
          '   •   BEST LAP: ' +
          formatTime(p.bestLapTime) +
          '   •   DRIFT BOOSTS: ' +
          p.stats.driftBoosts,
        w * 0.5,
        py + 92
      );

      // Standings table
      const tableX = px + 44;
      const tableY = py + 116;
      const rowH = 44;
      for (let i = 0; i < standings.length; i++) {
        const k = standings[i];
        const ry = tableY + i * rowH;
        roundRectPath(ctx, tableX, ry, panelW - 88, 38, 9);
        ctx.fillStyle = k.isPlayer
          ? 'rgba(255, 209, 102, 0.22)'
          : i % 2 === 0
          ? 'rgba(30, 41, 59, 0.65)'
          : 'rgba(15, 23, 42, 0.55)';
        ctx.fill();
        if (k.isPlayer) {
          ctx.strokeStyle = '#ffd166';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }

        // Rank
        ctx.textAlign = 'left';
        ctx.fillStyle = i === 0 ? '#facc15' : i === 1 ? '#e2e8f0' : i === 2 ? '#fb923c' : '#94a3b8';
        ctx.font = '900 18px sans-serif';
        ctx.fillText(ordinal(i + 1), tableX + 16, ry + 25);

        // Color swatch
        ctx.fillStyle = k.bodyColor;
        ctx.beginPath();
        ctx.arc(tableX + 86, ry + 19, 8, 0, Math.PI * 2);
        ctx.fill();

        // Driver Name
        ctx.fillStyle = k.isPlayer ? '#ffd166' : '#f8fafc';
        ctx.font = k.isPlayer ? '900 17px sans-serif' : '600 16px sans-serif';
        ctx.fillText(k.isPlayer ? k.name + ' (YOU)' : k.name, tableX + 110, ry + 25);

        // Time
        ctx.textAlign = 'right';
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 16px monospace';
        const timeStr = k.finishTime !== null ? formatTime(k.finishTime) : '+' + ((k.estimatedGap || 0.5).toFixed(2)) + 's';
        ctx.fillText(timeStr, tableX + panelW - 108, ry + 25);
      }
      ctx.restore();

      // Action buttons
      this._registerButton('restart', w * 0.5 - 230, py + panelH - 76, 214, 52, 'RACE AGAIN', {
        bg: '#e11d48',
        border: '#ffd166',
        borderWidth: 2.5,
        font: '900 18px sans-serif',
        radius: 14,
      });
      this._registerButton('title', w * 0.5 + 16, py + panelH - 76, 214, 52, 'MAIN MENU', {
        bg: '#1e293b',
        border: 'rgba(148, 163, 184, 0.5)',
        font: 'bold 17px sans-serif',
        radius: 14,
      });
    }
  }

  LGP.HUD = HUD;
})(window);
