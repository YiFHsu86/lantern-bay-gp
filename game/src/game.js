// Lantern Bay GP — Main Game Loop, Keyboard + Mouse Input Manager, & Race State Machine
(function (global) {
  'use strict';

  const LGP = (global.LanternGP = global.LanternGP || {});
  const { clamp } = LGP.utils;

  class Game {
    constructor() {
      this.canvas = global.document.getElementById('gameCanvas');
      this.audio = new LGP.AudioEngine();
      this.track = new LGP.Track();
      this.itemManager = new LGP.ItemManager(this.track);
      this.renderer = new LGP.Renderer(this.canvas, this.track);
      this.hud = new LGP.HUD(this.canvas, this.track);

      this.totalLaps = 3;
      this.mode = 'title'; // title | countdown | racing | paused | finished
      this.time = 0;
      this.raceTime = 0;
      this.countdownTimer = 0;
      this.lastCountdownStage = 4;

      this.karts = [];
      this.aiControllers = [];
      this.player = null;
      this.standings = [];

      // Input state (Keyboard + Mouse)
      this.keys = Object.create(null);
      this.mouse = {
        x: 640,
        y: 360,
        leftDown: false,
        rightDown: false,
        driving: false,
        hudDriftHold: false,
        itemQueued: false,
      };
      this.kbItemQueued = false;

      this._bindInput();
      this._setupRace(true); // Start live attract-mode AI race on Title Screen

      this.lastFrameTime = global.performance.now();
      this.accumulator = 0;
      this._loop = this._loop.bind(this);
      global.requestAnimationFrame(this._loop);

      // Expose clean telemetry handle for automated verification
      global.__LANTERN_GP__ = this;
    }

    _canvasCoords(e) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * this.canvas.width,
        y: ((e.clientY - rect.top) / rect.height) * this.canvas.height,
      };
    }

    _bindInput() {
      global.addEventListener('keydown', (e) => {
        this.audio.unlock();
        const code = e.code;
        if (
          code === 'ArrowUp' ||
          code === 'ArrowDown' ||
          code === 'ArrowLeft' ||
          code === 'ArrowRight' ||
          code === 'Space'
        ) {
          e.preventDefault();
        }
        this.keys[code] = true;

        if (code === 'KeyM') {
          this.audio.toggleMute();
          return;
        }
        if (code === 'KeyP' || code === 'Escape') {
          if (this.mode === 'racing') {
            this.mode = 'paused';
            this.audio.updateEngine(0, false, false, 0, false, false);
          } else if (this.mode === 'paused') {
            this.mode = 'racing';
          }
          return;
        }
        if (code === 'KeyR' && (this.mode === 'racing' || this.mode === 'paused' || this.mode === 'finished')) {
          this.startRace();
          return;
        }

        if (this.mode === 'title' && (code === 'Space' || code === 'Enter')) {
          this.startRace();
          return;
        }
        if (this.mode === 'finished' && (code === 'Space' || code === 'Enter')) {
          this.startRace();
          return;
        }
        if (
          this.mode === 'racing' &&
          (code === 'KeyE' || code === 'KeyX' || code === 'KeyF' || code === 'Enter')
        ) {
          this.kbItemQueued = true;
        }
      });

      global.addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
      });

      // Prevent context menu on canvas so right-click works cleanly for Mouse Drift
      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      this.canvas.addEventListener('mousedown', (e) => {
        this.audio.unlock();
        const pos = this._canvasCoords(e);
        this.mouse.x = pos.x;
        this.mouse.y = pos.y;

        if (e.button === 1 && this.mode === 'racing') {
          e.preventDefault();
          this.mouse.itemQueued = true;
          return;
        }
        if (e.button === 2) {
          this.mouse.rightDown = true;
          return;
        }
        if (e.button !== 0) return;

        // Check HUD / Menu clickable buttons first
        const hit = this.hud.hitTestButton(pos.x, pos.y);
        if (hit) {
          if (hit === 'start' || hit === 'restart') {
            this.startRace();
          } else if (hit === 'title') {
            this.returnToTitle();
          } else if (hit === 'resume') {
            this.mode = 'racing';
          } else if (hit === 'pause') {
            if (this.mode === 'racing') this.mode = 'paused';
            else if (this.mode === 'paused') this.mode = 'racing';
          } else if (hit === 'mute') {
            this.audio.toggleMute();
          } else if (hit === 'drift') {
            this.mouse.hudDriftHold = true;
          } else if (hit === 'item') {
            this.mouse.itemQueued = true;
          }
          return;
        }

        this.mouse.leftDown = true;
        if (this.mode === 'racing' || this.mode === 'countdown') {
          this.mouse.driving = true;
        }
      });

      global.addEventListener('mousemove', (e) => {
        const pos = this._canvasCoords(e);
        this.mouse.x = pos.x;
        this.mouse.y = pos.y;
      });

      global.addEventListener('mouseup', (e) => {
        if (e.button === 0) {
          this.mouse.leftDown = false;
          this.mouse.driving = false;
          this.mouse.hudDriftHold = false;
        } else if (e.button === 2) {
          this.mouse.rightDown = false;
        }
      });
    }

    _setupRace(isAttractMode) {
      this.karts = [];
      this.aiControllers = [];
      this.itemManager.reset();
      this.renderer.reset();
      this.hud.banners = [];
      this.raceTime = 0;

      // Place 8 karts on the 2x4 starting grid; player starts at grid slot 5 (row 3) so action is immediately visible ahead
      const roster = LGP.RACER_ROSTER;
      const playerGridSlot = 5;
      const aiSlots = [0, 1, 2, 3, 4, 6, 7];
      let aiIdx = 0;

      for (let i = 0; i < roster.length; i++) {
        const profile = roster[i];
        const slotIdx = profile.isPlayer ? playerGridSlot : aiSlots[aiIdx];
        const slot = this.track.getGridSlot(slotIdx);
        const kart = new LGP.Kart(i, profile, slot, this.totalLaps);
        this.karts.push(kart);

        if (profile.isPlayer) {
          this.player = kart;
          if (isAttractMode) {
            this.aiControllers.push({ kart, ctrl: new LGP.AIController(kart, 0) });
          }
        } else {
          this.aiControllers.push({ kart, ctrl: new LGP.AIController(kart, aiIdx) });
          aiIdx++;
        }
      }

      // Initialize exact starting grid progress & ranks (1st..8th) before countdown
      for (const k of this.karts) {
        const proj = this.track.projectPoint(k.x, k.y, k.trackIdx);
        k.trackIdx = proj.idx;
        k.trackT = proj.t;
        k.raceProgress = proj.t > 0.85 ? proj.t - 1.0 : proj.t;
      }
      this.standings = this.karts.slice().sort((a, b) => b.raceProgress - a.raceProgress);
      for (let i = 0; i < this.standings.length; i++) {
        this.standings[i].rank = i + 1;
      }

      // Snap camera immediately to player starting position
      this.renderer.camX = this.player.x + Math.cos(this.player.angle) * 50;
      this.renderer.camY = this.player.y + Math.sin(this.player.angle) * 50;
    }

    startRace() {
      this.audio.unlock();
      this._setupRace(false);
      this.mode = 'countdown';
      this.countdownTimer = 3.4;
      this.lastCountdownStage = 4;
    }

    returnToTitle() {
      this._setupRace(true);
      this.mode = 'title';
      this.audio.updateEngine(0, false, false, 0, false, false);
    }

    _readPlayerInput() {
      const k = this.keys;
      const up = !!(k.ArrowUp || k.KeyW);
      const down = !!(k.ArrowDown || k.KeyS);
      const left = !!(k.ArrowLeft || k.KeyA);
      const right = !!(k.ArrowRight || k.KeyD);
      const kbDrift = !!(k.Space || k.ShiftLeft || k.ShiftRight);

      let throttle = (up ? 1 : 0) - (down ? 1 : 0);
      let steer = (right ? 1 : 0) - (left ? 1 : 0);
      let drift = kbDrift || this.mouse.rightDown || this.mouse.hudDriftHold;

      // Mouse driving seamlessly engages when left mouse is held on canvas and no keyboard driving key overrides it
      if (this.mouse.driving && !up && !down && !left && !right) {
        throttle = 1;
        // Horizontal steering relative to canvas center
        const dx = (this.mouse.x - this.canvas.width * 0.5) / 260;
        steer = clamp(dx, -1, 1);
      }

      const useItem = this.kbItemQueued || this.mouse.itemQueued;
      this.kbItemQueued = false;
      this.mouse.itemQueued = false;

      return { throttle, steer, drift, useItem };
    }

    _stepPhysics(dt) {
      this.time += dt;
      this.hud.update(dt);

      if (this.mode === 'paused') {
        return;
      }

      // Title screen runs live AI demo race in background
      if (this.mode === 'title') {
        this.raceTime += dt;
        this._updateKartsAndWorld(dt, true);
        this.renderer.updateEffects(dt, this.player, true);
        return;
      }

      // Countdown before race starts
      if (this.mode === 'countdown') {
        this.countdownTimer -= dt;
        const stage =
          this.countdownTimer > 2.4
            ? 3
            : this.countdownTimer > 1.4
            ? 2
            : this.countdownTimer > 0.4
            ? 1
            : 0;
        if (stage < this.lastCountdownStage) {
          this.lastCountdownStage = stage;
          this.audio.playCountdown(stage === 0);
        }

        // Allow subtle engine revving sound during countdown
        const input = this._readPlayerInput();
        this.audio.updateEngine(input.throttle > 0 ? 0.35 : 0.08, false, false, 0, false, true);

        if (this.countdownTimer <= 0) {
          this.mode = 'racing';
          // Boost Start bonus if player holds accelerate as lights go green!
          if (input.throttle > 0) {
            this.player.applyBoost(145, 0.9, 2);
            this.audio.playBoost(2);
            this.hud.pushBanner('BOOST START!', '#4ade80', 1.4);
          } else {
            this.hud.pushBanner('GO!', '#4ade80', 1.0);
          }
        }
        this.renderer.updateEffects(dt, this.player, false);
        return;
      }

      if (this.mode === 'racing') {
        this.raceTime += dt;
        this._updateKartsAndWorld(dt, false);
        this.renderer.updateEffects(dt, this.player, false);

        const p = this.player;
        this.audio.updateEngine(
          Math.abs(p.speed) / p.maxSpeed,
          p.boostTimer > 0,
          p.isDrifting,
          p.driftTier,
          p.isOffroad,
          true
        );

        if (p.finished) {
          this._finishRace();
        }
        return;
      }

      if (this.mode === 'finished') {
        // Keep karts coasting / cruising cleanly on track behind results overlay
        this._updateKartsAndWorld(dt, true);
        this.renderer.updateEffects(dt, this.player, false);
        this.audio.updateEngine(0, false, false, 0, false, false);
      }
    }

    _updateKartsAndWorld(dt, aiDrivesPlayer) {
      const emit = (x, y, c, n, s) => this.renderer.emitParticles(x, y, c, n, s);
      const skid = (x1, y1, x2, y2) => this.renderer.addSkid(x1, y1, x2, y2);
      const shake = (amt) => this.renderer.addShake(amt);

      const onLapAdvance = (kart) => {
        if (!kart.isPlayer || aiDrivesPlayer) return;
        if (kart.finished) return;
        if (kart.lap === kart.totalLaps) {
          this.audio.playLap(true);
          this.hud.pushBanner('FINAL LAP!', '#ff4757', 2.0);
        } else {
          this.audio.playLap(false);
          this.hud.pushBanner('LAP ' + kart.lap + ' / ' + kart.totalLaps, '#ffd166', 1.4);
        }
      };

      // Update player kart
      if (!aiDrivesPlayer) {
        const pInput = this._readPlayerInput();
        if (pInput.useItem) {
          this.itemManager.useItem(this.player, this.karts, this.audio, emit);
        }
        this.player.update(dt, pInput, this.track, this.raceTime, this.audio, emit, skid, onLapAdvance);
      } else {
        // Auto-pilot for player kart during title screen or post-finish celebration
        const autoCtrl =
          this.aiControllers.find((a) => a.kart === this.player) ||
          { ctrl: new LGP.AIController(this.player, 0) };
        const aiIn = autoCtrl.ctrl.computeInput(dt, this.track, this.karts, this.itemManager, null);
        this.player.update(dt, aiIn, this.track, this.raceTime, null, emit, skid, null);
      }

      // Update 7 AI karts
      for (const entry of this.aiControllers) {
        if (entry.kart === this.player) continue;
        const aiInput = entry.ctrl.computeInput(
          dt,
          this.track,
          this.karts,
          this.itemManager,
          aiDrivesPlayer ? null : this.player
        );
        if (aiInput.useItem) {
          this.itemManager.useItem(entry.kart, this.karts, null, emit);
        }
        entry.kart.update(dt, aiInput, this.track, this.raceTime, null, emit, skid, null);
      }

      // Kart-to-kart collisions
      LGP.resolveKartCollisions(this.karts, aiDrivesPlayer ? null : this.audio, emit, shake);

      // Items, rockets, hazards
      this.itemManager.update(dt, this.karts, aiDrivesPlayer ? null : this.audio, emit, shake);

      // Rank all 8 karts by continuous raceProgress
      this.standings = this.karts.slice().sort((a, b) => b.raceProgress - a.raceProgress);
      for (let i = 0; i < this.standings.length; i++) {
        this.standings[i].rank = i + 1;
      }
    }

    _finishRace() {
      this.mode = 'finished';
      // Estimate realistic gap times for AI karts still on track relative to finish line (totalLaps)
      for (const k of this.standings) {
        if (k.finishTime === null) {
          const lapsBehind = Math.max(0.02, this.totalLaps - k.raceProgress);
          k.estimatedGap = lapsBehind * 15.5;
        }
      }
      this.audio.playFinish(this.player.rank === 1);
      if (this.player.rank <= 3) {
        this.renderer.spawnConfetti();
      }
    }

    _render() {
      this.renderer.renderWorld(this.time, this.karts, this.itemManager, this.player, this.mouse);
      if (this.mode === 'finished') {
        this.renderer.renderConfetti();
      }
      this.hud.render({
        mode: this.mode,
        time: this.time,
        raceTime: this.raceTime,
        countdownTimer: this.countdownTimer,
        player: this.player,
        karts: this.karts,
        standings: this.standings,
        muted: this.audio.muted,
      });
    }

    _loop(now) {
      const frameDt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
      this.lastFrameTime = now;
      this.accumulator += frameDt;
      const fixedDt = 1 / 60;
      while (this.accumulator >= fixedDt) {
        this._stepPhysics(fixedDt);
        this.accumulator -= fixedDt;
      }
      this._render();
      global.requestAnimationFrame(this._loop);
    }
  }

  global.addEventListener('DOMContentLoaded', function () {
    new Game();
  });
})(window);
