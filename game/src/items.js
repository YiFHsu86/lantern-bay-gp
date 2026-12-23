// Lantern Bay GP — Item Boxes, Projectiles, Hazards, & Power-Up System
(function (global) {
  'use strict';

  const LGP = (global.LanternGP = global.LanternGP || {});
  const { distSq, angleDiff, normalizeAngle } = LGP.utils;

  const ITEM_DEFS = {
    turbo: {
      id: 'turbo',
      name: 'Lantern Turbo',
      shortName: 'TURBO',
      color: '#ff9f1c',
      accent: '#fff3b0',
    },
    rocket: {
      id: 'rocket',
      name: 'Paper Rocket',
      shortName: 'ROCKET',
      color: '#ff4757',
      accent: '#ffd166',
    },
    urchin: {
      id: 'urchin',
      name: 'Sea Urchin',
      shortName: 'URCHIN',
      color: '#a855f7',
      accent: '#f0abfc',
    },
    shield: {
      id: 'shield',
      name: 'Jade Shield',
      shortName: 'SHIELD',
      color: '#10b981',
      accent: '#a7f3d0',
    },
  };

  class ItemManager {
    constructor(track) {
      this.track = track;
      this.boxes = [];
      this.projectiles = [];
      this.hazards = [];
      this.reset();
    }

    reset() {
      this.boxes = this.track.itemBoxSpawns.map((s) => ({
        id: s.id,
        x: s.x,
        y: s.y,
        t: s.t,
        active: true,
        respawnTimer: 0,
        spinOffset: s.id * 0.7,
      }));
      this.projectiles = [];
      this.hazards = [];
    }

    rollItemForRank(rank) {
      // Fair arcade weighting: leaders get defensive/trap items, trailing racers get more catch-up items
      const r = Math.random();
      if (rank === 1) {
        if (r < 0.38) return 'urchin';
        if (r < 0.76) return 'shield';
        if (r < 0.92) return 'turbo';
        return 'rocket';
      } else if (rank <= 4) {
        if (r < 0.30) return 'turbo';
        if (r < 0.58) return 'rocket';
        if (r < 0.80) return 'shield';
        return 'urchin';
      } else {
        if (r < 0.48) return 'turbo';
        if (r < 0.82) return 'rocket';
        return 'shield';
      }
    }

    useItem(kart, karts, audio, emitParticles) {
      const item = kart.heldItem;
      if (!item || kart.rouletteTimer > 0) return false;
      kart.heldItem = null;

      if (kart.isPlayer && audio) {
        audio.playItemUse(item);
      }

      if (item === 'turbo') {
        kart.applyBoost(210, 1.55, 3);
        if (emitParticles) {
          emitParticles(kart.x, kart.y, '#ffd166', 18, 220);
        }
      } else if (item === 'shield') {
        kart.shieldTimer = 6.5;
        if (emitParticles) {
          emitParticles(kart.x, kart.y, '#34d399', 16, 170);
        }
      } else if (item === 'urchin') {
        const dropX = kart.x - Math.cos(kart.angle) * 32;
        const dropY = kart.y - Math.sin(kart.angle) * 32;
        this.hazards.push({
          x: dropX,
          y: dropY,
          ownerId: kart.id,
          radius: 17,
          life: 18.0,
          graceTimer: 0.45,
          pulse: 0,
        });
      } else if (item === 'rocket') {
        const spawnX = kart.x + Math.cos(kart.angle) * 30;
        const spawnY = kart.y + Math.sin(kart.angle) * 30;
        this.projectiles.push({
          x: spawnX,
          y: spawnY,
          angle: kart.angle,
          speed: 720,
          ownerId: kart.id,
          radius: 15,
          life: 4.2,
          trackIdx: kart.trackIdx,
          hitCount: 0,
        });
      }

      kart.stats.itemsUsed++;
      return true;
    }

    update(dt, karts, audio, emitParticles, onShake) {
      // 1. Update item boxes & check pickup
      for (const box of this.boxes) {
        if (!box.active) {
          box.respawnTimer -= dt;
          if (box.respawnTimer <= 0) {
            box.active = true;
            box.respawnTimer = 0;
          }
          continue;
        }
        for (const kart of karts) {
          if (kart.finished) continue;
          if (distSq(box.x, box.y, kart.x, kart.y) < 33 * 33) {
            box.active = false;
            box.respawnTimer = 4.5;
            if (!kart.heldItem && kart.rouletteTimer <= 0) {
              kart.pendingItem = this.rollItemForRank(kart.rank);
              kart.rouletteTimer = kart.isPlayer ? 0.85 : 0.35;
              kart.stats.itemsPicked++;
              if (kart.isPlayer && audio) {
                audio.playItemPickup();
              }
            }
            if (emitParticles) {
              emitParticles(box.x, box.y, '#ffd166', 14, 180);
            }
            break;
          }
        }
      }

      // 2. Update Paper Rockets (track-following + gentle homing on target ahead)
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.projectiles.splice(i, 1);
          continue;
        }

        // Find nearest rival ahead within 360px
        let target = null;
        let bestD2 = 360 * 360;
        for (const k of karts) {
          if (k.id === p.ownerId || k.finished) continue;
          const d2 = distSq(p.x, p.y, k.x, k.y);
          if (d2 < bestD2) {
            const angTo = Math.atan2(k.y - p.y, k.x - p.x);
            if (Math.abs(angleDiff(p.angle, angTo)) < 1.15) {
              bestD2 = d2;
              target = k;
            }
          }
        }

        if (target) {
          const desired = Math.atan2(target.y - p.y, target.x - p.x);
          const diff = angleDiff(p.angle, desired);
          p.angle = normalizeAngle(p.angle + Math.max(-5.2 * dt, Math.min(5.2 * dt, diff)));
        } else {
          // Follow track spline naturally
          const proj = this.track.projectPoint(p.x, p.y, p.trackIdx);
          p.trackIdx = proj.idx;
          const ahead = this.track.getPointByIndex(proj.idx + 8);
          const desired = Math.atan2(ahead.y - p.y, ahead.x - p.x);
          const diff = angleDiff(p.angle, desired);
          p.angle = normalizeAngle(p.angle + Math.max(-3.6 * dt, Math.min(3.6 * dt, diff)));
        }

        p.x += Math.cos(p.angle) * p.speed * dt;
        p.y += Math.sin(p.angle) * p.speed * dt;

        // Check wall hit
        const projNow = this.track.projectPoint(p.x, p.y, p.trackIdx);
        p.trackIdx = projNow.idx;
        if (projNow.absLat > projNow.pt.barrierWidth + 12) {
          if (emitParticles) emitParticles(p.x, p.y, '#ff6b6b', 16, 200);
          this.projectiles.splice(i, 1);
          continue;
        }

        // Check kart hits
        let exploded = false;
        for (const k of karts) {
          if (k.id === p.ownerId || k.finished) continue;
          if (distSq(p.x, p.y, k.x, k.y) < 30 * 30) {
            exploded = true;
            if (k.shieldTimer > 0) {
              k.shieldTimer = 0;
              if (emitParticles) emitParticles(k.x, k.y, '#34d399', 22, 240);
              if (k.isPlayer && audio) audio.playBump();
            } else {
              k.triggerSpinout(1.05);
              if (emitParticles) emitParticles(k.x, k.y, '#ff4757', 24, 260);
              if (k.isPlayer && audio) audio.playSpinout();
              if (k.isPlayer && onShake) onShake(10);
            }
            break;
          }
        }
        if (exploded) {
          this.projectiles.splice(i, 1);
        }
      }

      // 3. Update Sea Urchin Hazards
      for (let i = this.hazards.length - 1; i >= 0; i--) {
        const h = this.hazards[i];
        h.life -= dt;
        h.graceTimer = Math.max(0, h.graceTimer - dt);
        h.pulse += dt * 5;
        if (h.life <= 0) {
          this.hazards.splice(i, 1);
          continue;
        }
        let triggered = false;
        for (const k of karts) {
          if (k.finished) continue;
          if (h.graceTimer > 0 && k.id === h.ownerId) continue;
          if (distSq(h.x, h.y, k.x, k.y) < 28 * 28) {
            triggered = true;
            if (k.shieldTimer > 0) {
              k.shieldTimer = 0;
              if (emitParticles) emitParticles(h.x, h.y, '#34d399', 18, 220);
              if (k.isPlayer && audio) audio.playBump();
            } else {
              k.triggerSpinout(0.95);
              if (emitParticles) emitParticles(h.x, h.y, '#c084fc', 22, 230);
              if (k.isPlayer && audio) audio.playSpinout();
              if (k.isPlayer && onShake) onShake(9);
            }
            break;
          }
        }
        if (triggered) {
          this.hazards.splice(i, 1);
        }
      }
    }
  }

  LGP.ITEM_DEFS = ITEM_DEFS;
  LGP.ItemManager = ItemManager;
})(window);
