// Lantern Bay GP — Arcade Kart Physics, Drift Mini-Turbo, Off-Road Slowdown, & Collisions
(function (global) {
  'use strict';

  const LGP = (global.LanternGP = global.LanternGP || {});
  const { clamp, normalizeAngle, distSq } = LGP.utils;

  const RACER_ROSTER = [
    { name: 'KAI', body: '#ff4757', accent: '#ffd166', helmet: '#ffffff', isPlayer: true },
    { name: 'HANA', body: '#ff6b9d', accent: '#fef08a', helmet: '#fce7f3', isPlayer: false },
    { name: 'REN', body: '#06b6d4', accent: '#cffafe', helmet: '#ecfeff', isPlayer: false },
    { name: 'SORA', body: '#3b82f6', accent: '#93c5fd', helmet: '#eff6ff', isPlayer: false },
    { name: 'YUKI', body: '#10b981', accent: '#a7f3d0', helmet: '#ecfdf5', isPlayer: false },
    { name: 'TAKU', body: '#f59e0b', accent: '#fef3c7', helmet: '#fffbeb', isPlayer: false },
    { name: 'MEI', body: '#a855f7', accent: '#e9d5ff', helmet: '#faf5ff', isPlayer: false },
    { name: 'JIN', body: '#f97316', accent: '#fed7aa', helmet: '#fff7ed', isPlayer: false },
  ];

  class Kart {
    constructor(id, profile, slot, totalLaps) {
      this.id = id;
      this.name = profile.name;
      this.bodyColor = profile.body;
      this.accentColor = profile.accent;
      this.helmetColor = profile.helmet;
      this.isPlayer = !!profile.isPlayer;
      this.totalLaps = totalLaps || 3;

      this.x = slot.x;
      this.y = slot.y;
      this.vx = 0;
      this.vy = 0;
      this.angle = slot.angle;
      this.speed = 0;
      this.radius = 18;

      // Steering & drift state
      this.steerInput = 0;
      this.wheelAngle = 0;
      this.isDrifting = false;
      this.driftDir = 0; // -1 left, +1 right
      this.driftCharge = 0;
      this.driftTier = 0; // 0, 1 (Blue), 2 (Orange), 3 (Gold)
      this.driftVisualAngle = 0;
      this.hopOffset = 0;
      this.hopVel = 0;

      // Boost, spinout, shield, items
      this.boostTimer = 0;
      this.boostBonus = 0;
      this.boostTier = 0;
      this.spinoutTimer = 0;
      this.spinVisual = 0;
      this.shieldTimer = 0;
      this.heldItem = null;
      this.pendingItem = null;
      this.rouletteTimer = 0;

      // Track & race progress
      this.trackIdx = slot.trackIdx;
      this.trackT = 0;
      this.lateral = 0;
      this.surface = 'road';
      this.isOffroad = false;
      this.lap = 1;
      this.checkpointStage = 0; // 0..3 ordered checkpoints per lap
      this.raceProgress = -0.05;
      this.rank = id + 1;
      this.finished = false;
      this.finishTime = null;
      this.lapStartTime = 0;
      this.bestLapTime = null;
      this.lastBoostPadCooldown = 0;

      // Base performance (tuned so skilled player beats AI cleanly)
      this.maxSpeed = this.isPlayer ? 415 : 378;
      this.accel = this.isPlayer ? 360 : 340;
      this.turnRate = 2.65;

      // Telemetry counters for verification & end-of-race highlights
      this.stats = {
        driftBoosts: 0,
        itemsPicked: 0,
        itemsUsed: 0,
        collisions: 0,
        offroadTime: 0,
      };
    }

    applyBoost(bonus, duration, tier) {
      if (bonus >= this.boostBonus || this.boostTimer <= 0.15) {
        this.boostBonus = bonus;
        this.boostTier = tier || 1;
      }
      this.boostTimer = Math.max(this.boostTimer, duration);
      this.speed = Math.max(this.speed, this.maxSpeed + bonus * 0.65);
    }

    triggerSpinout(duration) {
      if (this.spinoutTimer > 0.2) return;
      this.spinoutTimer = duration || 1.0;
      this.isDrifting = false;
      this.driftCharge = 0;
      this.driftTier = 0;
      this.boostTimer = 0;
      this.speed *= 0.35;
    }

    update(dt, input, track, raceTime, audio, emitParticles, addSkid, onLapAdvance) {
      // Update roulette timer
      if (this.rouletteTimer > 0) {
        this.rouletteTimer -= dt;
        if (this.rouletteTimer <= 0) {
          this.rouletteTimer = 0;
          this.heldItem = this.pendingItem;
          this.pendingItem = null;
        }
      }

      if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - dt);
      if (this.lastBoostPadCooldown > 0) this.lastBoostPadCooldown = Math.max(0, this.lastBoostPadCooldown - dt);

      // Hop physics for juicy drift start
      if (this.hopOffset > 0 || this.hopVel !== 0) {
        this.hopOffset += this.hopVel * dt;
        this.hopVel -= 380 * dt;
        if (this.hopOffset <= 0) {
          this.hopOffset = 0;
          this.hopVel = 0;
        }
      }

      // Spinout handling
      if (this.spinoutTimer > 0) {
        this.spinoutTimer = Math.max(0, this.spinoutTimer - dt);
        this.spinVisual += dt * 15;
        this.speed *= Math.pow(0.25, dt);
        this.x += Math.cos(this.angle) * this.speed * dt;
        this.y += Math.sin(this.angle) * this.speed * dt;
        this._resolveTrackAndLaps(dt, track, raceTime, audio, emitParticles, onLapAdvance);
        return;
      }
      this.spinVisual = 0;

      const throttle = input.throttle || 0; // -1..1
      const steer = clamp(input.steer || 0, -1, 1);
      const wantDrift = !!input.drift;
      this.steerInput = steer;
      this.wheelAngle += (steer * 0.55 - this.wheelAngle) * Math.min(1, dt * 14);

      // Boost decay
      if (this.boostTimer > 0) {
        this.boostTimer = Math.max(0, this.boostTimer - dt);
        if (this.boostTimer <= 0) {
          this.boostBonus = 0;
          this.boostTier = 0;
        }
      }

      // Drift initiation & release
      const canDrift = this.speed > 175 && !this.isOffroad;
      if (wantDrift && canDrift) {
        if (!this.isDrifting && Math.abs(steer) > 0.16) {
          this.isDrifting = true;
          this.driftDir = steer > 0 ? 1 : -1;
          this.driftCharge = 0;
          this.driftTier = 0;
          this.hopVel = 95;
        }
      } else if (this.isDrifting) {
        // Release drift -> award Mini-Turbo if charged!
        if (this.driftTier > 0) {
          const bonuses = [0, 125, 175, 225];
          const durations = [0, 0.78, 1.18, 1.58];
          this.applyBoost(bonuses[this.driftTier], durations[this.driftTier], this.driftTier);
          this.stats.driftBoosts++;
          if (this.isPlayer && audio) {
            audio.playBoost(this.driftTier);
          }
          if (emitParticles) {
            const colors = ['#ffffff', '#38bdf8', '#fb923c', '#facc15'];
            emitParticles(this.x, this.y, colors[this.driftTier], 14 + this.driftTier * 4, 210);
          }
        }
        this.isDrifting = false;
        this.driftDir = 0;
        this.driftCharge = 0;
        this.driftTier = 0;
      }

      // Active drift charging & steering curve
      let effectiveTurn = 0;
      if (this.isDrifting) {
        // Charge faster when leaning into the drift direction
        const lean = steer * this.driftDir; // -1 (countersteer) to +1 (deep lean)
        const chargeRate = 0.72 + Math.max(0, lean) * 0.55;
        this.driftCharge += dt * chargeRate;
        if (this.driftCharge >= 1.95) this.driftTier = 3;
        else if (this.driftCharge >= 1.18) this.driftTier = 2;
        else if (this.driftCharge >= 0.48) this.driftTier = 1;

        // Smooth drift arc: baseline turn in driftDir, adjustable by countersteer/lean
        const steerMod = 0.65 + lean * 0.55; // 0.10 (wide) to 1.20 (tight)
        effectiveTurn = this.driftDir * this.turnRate * 1.18 * steerMod;

        const targetVisual = this.driftDir * 0.34;
        this.driftVisualAngle += (targetVisual - this.driftVisualAngle) * Math.min(1, dt * 10);

        // Emit drift sparks & skid marks
        if (addSkid) {
          const backX = this.x - Math.cos(this.angle) * 14;
          const backY = this.y - Math.sin(this.angle) * 14;
          const sideX = -Math.sin(this.angle) * 10;
          const sideY = Math.cos(this.angle) * 10;
          addSkid(backX + sideX, backY + sideY, backX - sideX, backY - sideY);
        }
        if (emitParticles && Math.random() < 0.65) {
          const sparkColors = ['#e2e8f0', '#38bdf8', '#fb923c', '#facc15'];
          const backX = this.x - Math.cos(this.angle) * 16;
          const backY = this.y - Math.sin(this.angle) * 16;
          emitParticles(backX, backY, sparkColors[this.driftTier], 1, 110);
        }
      } else {
        const speedFactor = clamp(Math.abs(this.speed) / 140, 0.25, 1.0);
        const dirSign = this.speed >= -5 ? 1 : -1;
        effectiveTurn = steer * this.turnRate * speedFactor * dirSign;
        this.driftVisualAngle += (0 - this.driftVisualAngle) * Math.min(1, dt * 11);
      }

      this.angle = normalizeAngle(this.angle + effectiveTurn * dt);

      // Compute top speed cap considering boost, shield, drift drag, and off-road slowdown
      const isProtectedFromOffroad = this.boostTimer > 0 || this.shieldTimer > 0;
      const offroadMult = this.isOffroad && !isProtectedFromOffroad ? 0.56 : 1.0;
      const shieldBonus = this.shieldTimer > 0 ? 24 : 0;
      const driftCapMult = this.isDrifting ? 0.94 : 1.0;
      const topSpeed = (this.maxSpeed * driftCapMult + this.boostBonus + shieldBonus) * offroadMult;

      if (throttle > 0) {
        if (this.speed < topSpeed) {
          const accelBoost = this.boostTimer > 0 ? 1.85 : 1.0;
          this.speed = Math.min(topSpeed, this.speed + this.accel * throttle * accelBoost * dt);
        } else {
          // Smoothly bleed excess speed (e.g. after boost ends or entering off-road)
          const decelRate = this.isOffroad && !isProtectedFromOffroad ? 440 : 280;
          this.speed = Math.max(topSpeed, this.speed - decelRate * dt);
        }
      } else if (throttle < 0) {
        if (this.speed > 20) {
          this.speed += 480 * throttle * dt;
        } else {
          this.speed += 220 * throttle * dt;
        }
      } else {
        // Natural rolling drag
        this.speed *= Math.pow(0.45, dt);
        if (Math.abs(this.speed) < 3) this.speed = 0;
        if (this.speed > topSpeed) {
          const decelRate = this.isOffroad && !isProtectedFromOffroad ? 440 : 280;
          this.speed = Math.max(topSpeed, this.speed - decelRate * dt);
        }
      }
      if (this.speed < -130) this.speed = -130;

      // Velocity & integration
      this.vx = Math.cos(this.angle) * this.speed;
      this.vy = Math.sin(this.angle) * this.speed;
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // Off-road dust particles
      if (this.isOffroad && Math.abs(this.speed) > 65) {
        this.stats.offroadTime += dt;
        if (emitParticles && Math.random() < 0.45) {
          emitParticles(this.x, this.y, '#d6be8c', 1, 75);
        }
      }

      // Boost exhaust flames
      if (this.boostTimer > 0 && emitParticles && Math.random() < 0.75) {
        const ex = this.x - Math.cos(this.angle) * 19;
        const ey = this.y - Math.sin(this.angle) * 19;
        emitParticles(ex, ey, this.boostTier >= 3 ? '#facc15' : '#fb923c', 1, 130);
      }

      // Boost pad check
      if (this.lastBoostPadCooldown <= 0) {
        for (const pad of track.boostPads) {
          if (distSq(this.x, this.y, pad.x, pad.y) < pad.radius * pad.radius) {
            this.applyBoost(190, 1.15, 2);
            this.lastBoostPadCooldown = 0.6;
            if (this.isPlayer && audio) audio.playBoost(2);
            if (emitParticles) emitParticles(pad.x, pad.y, '#38bdf8', 14, 190);
            break;
          }
        }
      }

      this._resolveTrackAndLaps(dt, track, raceTime, audio, emitParticles, onLapAdvance);
    }

    _resolveTrackAndLaps(dt, track, raceTime, audio, emitParticles, onLapAdvance) {
      const proj = track.projectPoint(this.x, this.y, this.trackIdx);
      const prevT = this.trackT;
      this.trackIdx = proj.idx;
      this.trackT = proj.t;
      this.lateral = proj.lateral;
      this.surface = proj.surface;
      this.isOffroad = proj.surface === 'offroad' || proj.surface === 'wall';

      // Barrier / wall collision resolution
      const maxLat = proj.pt.barrierWidth - this.radius;
      if (Math.abs(proj.lateral) > maxLat) {
        const sign = proj.lateral >= 0 ? 1 : -1;
        this.x = proj.pt.x + proj.pt.nx * sign * maxLat;
        this.y = proj.pt.y + proj.pt.ny * sign * maxLat;
        this.lateral = sign * maxLat;
        this.speed *= 0.82;
        this.stats.collisions++;
        // Nudge angle slightly back toward track tangent to prevent sticking
        const diff = normalizeAngle(proj.pt.angle - this.angle);
        this.angle = normalizeAngle(this.angle + diff * 0.25);
        if (this.isPlayer && audio && Math.abs(this.speed) > 90) {
          audio.playBump();
        }
        if (emitParticles) {
          emitParticles(this.x, this.y, '#ffd166', 5, 130);
        }
      }

      // Checkpoint progression (ordered quarters: 0.15 -> 0.40 -> 0.65 -> 0.85 -> wrap to 0)
      const t = this.trackT;
      if (this.checkpointStage === 0 && t > 0.15 && t < 0.35) {
        this.checkpointStage = 1;
      } else if (this.checkpointStage === 1 && t > 0.40 && t < 0.62) {
        this.checkpointStage = 2;
      } else if (this.checkpointStage === 2 && t > 0.65 && t < 0.88) {
        this.checkpointStage = 3;
      } else if (this.checkpointStage === 3 && prevT > 0.82 && t < 0.18) {
        // Completed a valid forward lap!
        this.checkpointStage = 0;
        const lapDuration = raceTime - this.lapStartTime;
        if (lapDuration > 4 && (this.bestLapTime === null || lapDuration < this.bestLapTime)) {
          this.bestLapTime = lapDuration;
        }
        this.lapStartTime = raceTime;
        this.lap++;

        if (this.lap > this.totalLaps && !this.finished) {
          this.finished = true;
          this.finishTime = raceTime;
          this.lap = this.totalLaps;
        }
        if (onLapAdvance) {
          onLapAdvance(this);
        }
      }

      // Continuous race progress for exact 1st-8th ranking
      // Handle starting grid slightly behind t=0 (t > 0.90 before crossing start on lap 1)
      let adjT = t;
      if (this.lap === 1 && this.checkpointStage === 0 && t > 0.85) {
        adjT = t - 1.0;
      }
      if (this.finished) {
        this.raceProgress = this.totalLaps + 1 + (1 / (this.finishTime + 1));
      } else {
        this.raceProgress = (this.lap - 1) + adjT;
      }
    }
  }

  function resolveKartCollisions(karts, audio, emitParticles, onShake) {
    const minDist = 35;
    const minDistSq = minDist * minDist;
    for (let i = 0; i < karts.length; i++) {
      for (let j = i + 1; j < karts.length; j++) {
        const a = karts[i];
        const b = karts[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < minDistSq && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const nx = dx / d;
          const ny = dy / d;
          const overlap = (minDist - d) * 0.65;

          const aPush = b.shieldTimer > 0 && a.shieldTimer <= 0 ? 1.6 : 1.0;
          const bPush = a.shieldTimer > 0 && b.shieldTimer <= 0 ? 1.6 : 1.0;

          a.x -= nx * overlap * aPush;
          a.y -= ny * overlap * aPush;
          b.x += nx * overlap * bPush;
          b.y += ny * overlap * bPush;

          // Light elastic bump without making side-by-side racing sticky
          a.speed *= 0.985;
          b.speed *= 0.985;
          a.stats.collisions++;
          b.stats.collisions++;

          if ((a.isPlayer || b.isPlayer) && audio) {
            audio.playBump();
            if (onShake) onShake(4);
          }
          if (emitParticles) {
            emitParticles((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, '#fef08a', 6, 150);
          }
        }
      }
    }
  }

  LGP.RACER_ROSTER = RACER_ROSTER;
  LGP.Kart = Kart;
  LGP.resolveKartCollisions = resolveKartCollisions;
})(window);
