// Lantern Bay GP — 2D Coastal World Renderer, Dynamic Lighting, Karts & Particle Effects
(function (global) {
  'use strict';

  const LGP = (global.LanternGP = global.LanternGP || {});
  const { lerp, clamp } = LGP.utils;

  class Renderer {
    constructor(canvas, track) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.track = track;

      this.camX = 1180;
      this.camY = 1860;
      this.camZoom = 1.0;
      this.shakeMag = 0;

      this.particles = [];
      this.skidMarks = [];
      this.confetti = [];
    }

    reset() {
      this.particles = [];
      this.skidMarks = [];
      this.confetti = [];
      this.shakeMag = 0;
    }

    addShake(amount) {
      this.shakeMag = Math.min(14, Math.max(this.shakeMag, amount));
    }

    emitParticles(x, y, color, count, speed) {
      for (let i = 0; i < count; i++) {
        if (this.particles.length > 360) this.particles.shift();
        const ang = Math.random() * Math.PI * 2;
        const spd = (0.3 + Math.random() * 0.7) * (speed || 140);
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: 2.5 + Math.random() * 4.2,
          color,
          life: 0.28 + Math.random() * 0.34,
          maxLife: 0.62,
        });
      }
    }

    addSkid(x1, y1, x2, y2) {
      if (this.skidMarks.length > 260) this.skidMarks.shift();
      this.skidMarks.push({ x1, y1, x2, y2, alpha: 0.42 });
    }

    spawnConfetti() {
      const colors = ['#ffd166', '#ff4757', '#38bdf8', '#34d399', '#f472b6', '#ffffff'];
      for (let i = 0; i < 90; i++) {
        this.confetti.push({
          x: Math.random() * this.canvas.width,
          y: -20 - Math.random() * 280,
          vx: (Math.random() - 0.5) * 90,
          vy: 110 + Math.random() * 140,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 8,
          w: 6 + Math.random() * 6,
          h: 4 + Math.random() * 4,
          color: colors[i % colors.length],
        });
      }
    }

    updateEffects(dt, focusKart, isTitleMode) {
      // Smooth camera tracking with lookahead
      if (focusKart) {
        const lookDist = isTitleMode ? 40 : clamp(focusKart.speed * 0.24, 30, 115);
        const targetX = focusKart.x + Math.cos(focusKart.angle) * lookDist;
        const targetY = focusKart.y + Math.sin(focusKart.angle) * lookDist;
        this.camX = lerp(this.camX, targetX, Math.min(1, dt * 7.5));
        this.camY = lerp(this.camY, targetY, Math.min(1, dt * 7.5));

        const targetZoom = isTitleMode
          ? 0.88
          : focusKart.boostTimer > 0
          ? 0.91
          : 1.0;
        this.camZoom = lerp(this.camZoom, targetZoom, Math.min(1, dt * 4.5));
      }

      if (this.shakeMag > 0) {
        this.shakeMag = Math.max(0, this.shakeMag - dt * 28);
      }

      // Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.pow(0.25, dt);
        p.vy *= Math.pow(0.25, dt);
      }

      // Fade skidmarks slowly
      for (let i = this.skidMarks.length - 1; i >= 0; i--) {
        this.skidMarks[i].alpha -= dt * 0.055;
        if (this.skidMarks[i].alpha <= 0.01) {
          this.skidMarks.splice(i, 1);
        }
      }

      // Confetti
      for (const c of this.confetti) {
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += c.vrot * dt;
        if (c.y > this.canvas.height + 20) {
          c.y = -15;
          c.x = Math.random() * this.canvas.width;
        }
      }
    }

    renderWorld(time, karts, itemManager, playerKart, mouseDriveState) {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;

      ctx.save();
      ctx.fillStyle = '#092038';
      ctx.fillRect(0, 0, w, h);

      const shakeX = this.shakeMag > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
      const shakeY = this.shakeMag > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;

      ctx.translate(w * 0.5 + shakeX, h * 0.5 + shakeY);
      ctx.scale(this.camZoom, this.camZoom);
      ctx.translate(-this.camX, -this.camY);

      // 1. Pre-rendered static track & island map (cropped to visible viewport)
      const viewW = w / this.camZoom + 120;
      const viewH = h / this.camZoom + 120;
      const sx = clamp(Math.floor(this.camX - viewW * 0.5), 0, this.track.worldWidth);
      const sy = clamp(Math.floor(this.camY - viewH * 0.5), 0, this.track.worldHeight);
      const sw = clamp(Math.ceil(viewW), 1, this.track.worldWidth - sx);
      const sh = clamp(Math.ceil(viewH), 1, this.track.worldHeight - sy);
      if (sw > 0 && sh > 0) {
        ctx.drawImage(this.track.offscreen, sx, sy, sw, sh, sx, sy, sw, sh);
      }

      // 2. Bobbing harbor boats
      for (const b of this.track.boats) {
        const bob = Math.sin(time * 2.1 + b.phase) * 3;
        ctx.save();
        ctx.translate(b.x, b.y + bob);
        ctx.rotate(b.angle + Math.sin(time * 1.3 + b.phase) * 0.05);
        ctx.fillStyle = 'rgba(125, 211, 252, 0.22)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 36, 15, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.moveTo(26, 0);
        ctx.quadraticCurveTo(10, 12, -22, 9);
        ctx.lineTo(-22, -9);
        ctx.quadraticCurveTo(10, -12, 26, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-10, -5, 14, 10);
        ctx.restore();
      }

      // 3. Skid marks
      if (this.skidMarks.length > 0) {
        ctx.lineCap = 'round';
        ctx.lineWidth = 4;
        for (const s of this.skidMarks) {
          ctx.fillStyle = `rgba(15, 18, 26, ${s.alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(s.x1, s.y1, 2.4, 0, Math.PI * 2);
          ctx.arc(s.x2, s.y2, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 4. Animated Boost Pads
      for (const pad of this.track.boostPads) {
        ctx.save();
        ctx.translate(pad.x, pad.y);
        ctx.rotate(pad.angle);
        ctx.fillStyle = 'rgba(14, 165, 233, 0.25)';
        ctx.fillRect(-30, -22, 60, 44);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.strokeRect(-30, -22, 60, 44);

        const shift = (time * 3.5) % 1;
        for (let c = 0; c < 3; c++) {
          const cx = -18 + ((c + shift) % 3) * 18;
          ctx.strokeStyle = c === 1 ? '#fef08a' : '#38bdf8';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(cx - 7, -13);
          ctx.lineTo(cx + 5, 0);
          ctx.lineTo(cx - 7, 13);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 5. Spinning Lantern Item Boxes
      for (const box of itemManager.boxes) {
        if (!box.active) continue;
        const rot = time * 2.4 + box.spinOffset;
        const pulse = 1 + Math.sin(time * 4 + box.spinOffset) * 0.08;
        ctx.save();
        ctx.translate(box.x, box.y);
        // Glow halo
        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 28);
        glow.addColorStop(0, 'rgba(255, 209, 102, 0.55)');
        glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(rot);
        ctx.scale(pulse, pulse);
        ctx.fillStyle = 'rgba(255, 209, 102, 0.88)';
        ctx.strokeStyle = '#fffbeb';
        ctx.lineWidth = 2.5;
        ctx.fillRect(-13, -13, 26, 26);
        ctx.strokeRect(-13, -13, 26, 26);

        ctx.rotate(-rot);
        ctx.fillStyle = '#7c2d12';
        ctx.font = 'bold 17px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', 0, 1);
        ctx.restore();
      }

      // 6. Sea Urchin Hazards
      for (const h of itemManager.hazards) {
        ctx.save();
        ctx.translate(h.x, h.y);
        const s = 1 + Math.sin(h.pulse) * 0.08;
        ctx.scale(s, s);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.arc(3, 4, 15, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 3;
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + h.pulse * 0.15;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * 18, Math.sin(a) * 18);
          ctx.stroke();
        }
        ctx.fillStyle = '#581c87';
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(-3, -2, 2.2, 0, Math.PI * 2);
        ctx.arc(3, -2, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 7. Paper Rockets
      for (const p of itemManager.projectiles) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        // Exhaust glow
        ctx.fillStyle = 'rgba(255, 209, 102, 0.75)';
        ctx.beginPath();
        ctx.moveTo(-12, -5);
        ctx.lineTo(-26 - Math.random() * 8, 0);
        ctx.lineTo(-12, 5);
        ctx.closePath();
        ctx.fill();

        // Rocket body
        ctx.fillStyle = '#ff4757';
        ctx.beginPath();
        ctx.moveTo(18, 0);
        ctx.lineTo(-12, -8);
        ctx.lineTo(-8, 0);
        ctx.lineTo(-12, 8);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // 8. Karts (sorted by Y for subtle depth overlap)
      const sortedKarts = karts.slice().sort((a, b) => a.y - b.y);
      for (const kart of sortedKarts) {
        this._drawKart(ctx, kart, time);
      }

      // 9. Particles
      for (const p of this.particles) {
        const alpha = clamp(p.life / p.maxLife, 0, 1);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.5 + alpha * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 10. Glowing Coastal Lantern Posts
      for (const lp of this.track.lanternPosts) {
        if (Math.abs(lp.x - this.camX) > viewW * 0.6 || Math.abs(lp.y - this.camY) > viewH * 0.6) {
          continue;
        }
        const flicker = 0.88 + Math.sin(time * 3.5 + lp.phase) * 0.12;
        const glowR = 46 * flicker;
        const grad = ctx.createRadialGradient(lp.x, lp.y, 2, lp.x, lp.y, glowR);
        grad.addColorStop(0, lp.color === '#ff6b6b' ? 'rgba(255, 107, 107, 0.42)' : 'rgba(255, 209, 102, 0.44)');
        grad.addColorStop(1, 'rgba(255, 209, 102, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, glowR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#472d30';
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = lp.color;
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(lp.x - 1.5, lp.y - 1.5, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // 11. Rotating Lighthouse Beam
      const lh = this.track.lighthouse;
      const beamAng = time * 0.7;
      ctx.save();
      ctx.translate(lh.x, lh.y);
      ctx.rotate(beamAng);
      const beamGrad = ctx.createLinearGradient(0, 0, 390, 0);
      beamGrad.addColorStop(0, 'rgba(254, 240, 138, 0.34)');
      beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(390, -75);
      ctx.lineTo(390, 75);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 12. Start/Finish Overhead Lantern Gantry
      const startPt = this.track.points[0];
      ctx.save();
      ctx.translate(startPt.x, startPt.y);
      ctx.rotate(startPt.angle);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-7, -startPt.halfWidth - 26, 14, 24);
      ctx.fillRect(-7, startPt.halfWidth + 2, 14, 24);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(-6, -startPt.halfWidth - 14, 12, (startPt.halfWidth + 14) * 2);
      // Warm banner lanterns across gantry
      for (let i = -3; i <= 3; i++) {
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(0, i * 32, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      ctx.restore();

      // Mouse-drive reticle indicator in screen space when holding left mouse button
      if (mouseDriveState && mouseDriveState.driving && playerKart) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 209, 102, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(mouseDriveState.x, mouseDriveState.y, 16, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 209, 102, 0.85)';
        ctx.beginPath();
        ctx.arc(mouseDriveState.x, mouseDriveState.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    _drawKart(ctx, kart, time) {
      ctx.save();
      ctx.translate(kart.x, kart.y - kart.hopOffset);

      // Soft ground shadow
      ctx.save();
      ctx.translate(4, 6 + kart.hopOffset);
      ctx.rotate(kart.angle + kart.driftVisualAngle + kart.spinVisual);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 23, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.rotate(kart.angle + kart.driftVisualAngle + kart.spinVisual);

      // Boost exhaust flames
      if (kart.boostTimer > 0) {
        const fl = 14 + Math.sin(time * 42) * 5 + kart.boostTier * 4;
        ctx.fillStyle = kart.boostTier >= 3 ? '#facc15' : '#fb923c';
        ctx.beginPath();
        ctx.moveTo(-20, -6);
        ctx.lineTo(-20 - fl, -3);
        ctx.lineTo(-20, 0);
        ctx.lineTo(-20 - fl, 3);
        ctx.lineTo(-20, 6);
        ctx.closePath();
        ctx.fill();
      }

      // Rear tires
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-17, -15, 11, 6);
      ctx.fillRect(-17, 9, 11, 6);

      // Front turning tires
      ctx.save();
      ctx.translate(12, -12);
      ctx.rotate(kart.wheelAngle);
      ctx.fillRect(-5, -3, 10, 6);
      ctx.restore();

      ctx.save();
      ctx.translate(12, 12);
      ctx.rotate(kart.wheelAngle);
      ctx.fillRect(-5, -3, 10, 6);
      ctx.restore();

      // Main chassis body
      ctx.fillStyle = kart.bodyColor;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.quadraticCurveTo(20, 10, 6, 11);
      ctx.lineTo(-18, 10);
      ctx.lineTo(-21, 5);
      ctx.lineTo(-21, -5);
      ctx.lineTo(-18, -10);
      ctx.lineTo(6, -11);
      ctx.quadraticCurveTo(20, -10, 22, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Racing stripe
      ctx.fillStyle = kart.accentColor;
      ctx.fillRect(-15, -3, 30, 6);

      // Rear spoiler
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-22, -11, 5, 22);
      ctx.fillStyle = kart.accentColor;
      ctx.fillRect(-21, -9, 3, 18);

      // Driver helmet & visor
      ctx.fillStyle = kart.helmetColor;
      ctx.beginPath();
      ctx.arc(-2, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(1.2, 0, 4.4, -0.85, 0.85);
      ctx.fill();

      // Drift tier glow spark at rear tires
      if (kart.isDrifting && kart.driftTier > 0) {
        const tierColors = ['#ffffff', '#38bdf8', '#fb923c', '#facc15'];
        ctx.fillStyle = tierColors[kart.driftTier];
        const r = 4.5 + kart.driftTier * 1.4 + Math.sin(time * 30) * 1.5;
        ctx.beginPath();
        ctx.arc(-18, -13, r, 0, Math.PI * 2);
        ctx.arc(-18, 13, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Jade Shield aura
      if (kart.shieldTimer > 0) {
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.9)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 28 + Math.sin(time * 9) * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
        ctx.fill();
      }

      ctx.restore();

      // Subtle floating tag above player or nearby AI
      ctx.save();
      ctx.font = kart.isPlayer ? 'bold 12px sans-serif' : '600 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = kart.isPlayer ? '#ffd166' : 'rgba(241, 245, 249, 0.78)';
      ctx.strokeStyle = 'rgba(8, 18, 31, 0.85)';
      ctx.lineWidth = 3;
      const label = kart.isPlayer ? '★ YOU' : kart.name;
      ctx.strokeText(label, kart.x, kart.y - 26 - kart.hopOffset);
      ctx.fillText(label, kart.x, kart.y - 26 - kart.hopOffset);
      ctx.restore();
    }

    renderConfetti() {
      const ctx = this.ctx;
      for (const c of this.confetti) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
        ctx.restore();
      }
    }
  }

  LGP.Renderer = Renderer;
})(window);
