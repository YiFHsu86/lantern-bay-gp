// Lantern Bay GP — AI Racer Controller (Lookahead Spline Following, Drifting, Avoidance & Items)
(function (global) {
  'use strict';

  const LGP = (global.LanternGP = global.LanternGP || {});
  const { clamp, angleDiff, distSq } = LGP.utils;

  class AIController {
    constructor(kart, tierIndex) {
      this.kart = kart;
      // Spread 7 AI racers across distinct skill/lane profiles so pack races look lively and fair
      // Player base maxSpeed is 415; AI top speeds range from 332 to 368 so player can reliably overtake and win!
      const skillTiers = [368, 362, 356, 350, 344, 338, 332];
      this.baseMaxSpeed = skillTiers[tierIndex % skillTiers.length];
      this.kart.maxSpeed = this.baseMaxSpeed;
      this.preferredLane = ((tierIndex % 5) - 2) * 24; // -48..+48 lateral lane
      this.laneTimer = 1.5 + tierIndex * 0.6;
      this.itemDecisionTimer = 0.8 + tierIndex * 0.25;
      this.targetLane = this.preferredLane;
    }

    computeInput(dt, track, karts, itemManager, playerKart) {
      const k = this.kart;

      // Gentle, fair rubber-banding (never boosts AI above 382 so player can win cleanly)
      if (playerKart && !playerKart.finished && !k.finished) {
        const gap = playerKart.raceProgress - k.raceProgress;
        if (gap > 0.28) {
          k.maxSpeed = Math.min(382, this.baseMaxSpeed + 16);
        } else if (gap < -0.16) {
          k.maxSpeed = Math.max(318, this.baseMaxSpeed - 22);
        } else {
          k.maxSpeed = this.baseMaxSpeed;
        }
      }

      // Periodically shift racing line for natural overtaking & variety
      this.laneTimer -= dt;
      if (this.laneTimer <= 0) {
        this.laneTimer = 2.0 + Math.random() * 2.5;
        this.targetLane = clamp(this.preferredLane + (Math.random() - 0.5) * 44, -66, 66);
      }

      // Look ahead on spline
      const lookSteps = k.speed > 320 ? 15 : 11;
      const aimPt = track.getPointByIndex(k.trackIdx + lookSteps);
      let laneOffset = this.targetLane;

      // Steer toward nearby boost pads if close
      for (const pad of track.boostPads) {
        if (distSq(k.x, k.y, pad.x, pad.y) < 150 * 150) {
          const padProj = track.projectPoint(pad.x, pad.y, k.trackIdx);
          laneOffset = clamp(padProj.lateral, -72, 72);
          break;
        }
      }

      // Dodge nearby Sea Urchin hazards
      for (const h of itemManager.hazards) {
        if (distSq(k.x, k.y, h.x, h.y) < 130 * 130) {
          const hProj = track.projectPoint(h.x, h.y, k.trackIdx);
          laneOffset = hProj.lateral > 0 ? -55 : 55;
          break;
        }
      }

      const targetX = aimPt.x + aimPt.nx * laneOffset;
      const targetY = aimPt.y + aimPt.ny * laneOffset;
      const desiredAngle = Math.atan2(targetY - k.y, targetX - k.x);
      const diff = angleDiff(k.angle, desiredAngle);

      const steer = clamp(diff * 2.35, -1, 1);

      // Drift on sharper corners when moving fast on road
      const shouldDrift = Math.abs(diff) > 0.36 && k.speed > 260 && !k.isOffroad;

      // Smart item usage
      let useItem = false;
      if (k.heldItem && k.rouletteTimer <= 0) {
        this.itemDecisionTimer -= dt;
        if (this.itemDecisionTimer <= 0) {
          this.itemDecisionTimer = 0.65 + Math.random() * 0.9;
          if (k.heldItem === 'turbo' && Math.abs(diff) < 0.25) {
            useItem = true;
          } else if (k.heldItem === 'shield') {
            useItem = true;
          } else if (k.heldItem === 'urchin') {
            // Drop if another kart is close behind
            for (const other of karts) {
              if (other.id !== k.id && distSq(k.x, k.y, other.x, other.y) < 170 * 170) {
                useItem = true;
                break;
              }
            }
          } else if (k.heldItem === 'rocket') {
            for (const other of karts) {
              if (other.id !== k.id && other.raceProgress > k.raceProgress && distSq(k.x, k.y, other.x, other.y) < 340 * 340) {
                useItem = true;
                break;
              }
            }
          }
        }
      }

      return {
        throttle: Math.abs(diff) > 1.15 ? 0.55 : 1.0,
        steer,
        drift: shouldDrift,
        useItem,
      };
    }
  }

  LGP.AIController = AIController;
})(window);
