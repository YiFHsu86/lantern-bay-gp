// Lantern Bay GP — Procedural Web Audio Synthesizer (Zero External Assets)
(function (global) {
  'use strict';

  const LGP = (global.LanternGP = global.LanternGP || {});

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.unlocked = false;
      this.engineOsc = null;
      this.engineSubOsc = null;
      this.engineGain = null;
      this.engineFilter = null;
      this.driftNoise = null;
      this.driftGain = null;
      this.driftFilter = null;
    }

    unlock() {
      if (this.unlocked && this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(function () {});
        }
        return;
      }
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.unlocked = true;
        this._initContinuousLoops();
      } catch (e) {
        this.ctx = null;
      }
    }

    _initContinuousLoops() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;

      // Engine synth
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.setValueAtTime(75, now);

      this.engineSubOsc = this.ctx.createOscillator();
      this.engineSubOsc.type = 'triangle';
      this.engineSubOsc.frequency.setValueAtTime(37.5, now);

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.setValueAtTime(260, now);

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.setValueAtTime(0.0001, now);

      this.engineOsc.connect(this.engineFilter);
      this.engineSubOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);

      this.engineOsc.start(now);
      this.engineSubOsc.start(now);

      // Drift tire screech noise buffer
      const bufferSize = this.ctx.sampleRate;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.driftNoise = this.ctx.createBufferSource();
      this.driftNoise.buffer = noiseBuffer;
      this.driftNoise.loop = true;

      this.driftFilter = this.ctx.createBiquadFilter();
      this.driftFilter.type = 'bandpass';
      this.driftFilter.frequency.setValueAtTime(1450, now);
      this.driftFilter.Q.setValueAtTime(5.5, now);

      this.driftGain = this.ctx.createGain();
      this.driftGain.gain.setValueAtTime(0.0001, now);

      this.driftNoise.connect(this.driftFilter);
      this.driftFilter.connect(this.driftGain);
      this.driftGain.connect(this.ctx.destination);
      this.driftNoise.start(now);
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.muted && this.ctx) {
        const now = this.ctx.currentTime;
        if (this.engineGain) this.engineGain.gain.setTargetAtTime(0.0001, now, 0.04);
        if (this.driftGain) this.driftGain.gain.setTargetAtTime(0.0001, now, 0.04);
      }
      return this.muted;
    }

    updateEngine(speedRatio, isBoosting, isDrifting, driftTier, isOffroad, active) {
      if (!this.ctx || !this.engineGain || !this.driftGain) return;
      const now = this.ctx.currentTime;
      if (this.muted || !active) {
        this.engineGain.gain.setTargetAtTime(0.0001, now, 0.06);
        this.driftGain.gain.setTargetAtTime(0.0001, now, 0.05);
        return;
      }

      const clamped = Math.max(0, Math.min(1.5, speedRatio));
      const baseFreq = 62 + clamped * 135 + (isBoosting ? 36 : 0);
      this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.05);
      this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(
        isOffroad ? 210 : 280 + clamped * 620 + (isBoosting ? 400 : 0),
        now,
        0.06
      );
      this.engineGain.gain.setTargetAtTime(0.045 + Math.min(clamped, 1) * 0.035, now, 0.06);

      if (isDrifting && clamped > 0.28) {
        this.driftFilter.frequency.setTargetAtTime(1250 + driftTier * 360, now, 0.05);
        this.driftGain.gain.setTargetAtTime(0.028 + driftTier * 0.008, now, 0.04);
      } else {
        this.driftGain.gain.setTargetAtTime(0.0001, now, 0.05);
      }
    }

    _tone(freq, endFreq, duration, type, volume, delay) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime + (delay || 0);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume || 0.12, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playCountdown(isGo) {
      if (isGo) {
        this._tone(523.25, 523.25, 0.35, 'triangle', 0.14, 0);
        this._tone(659.25, 659.25, 0.35, 'triangle', 0.13, 0.03);
        this._tone(783.99, 1046.5, 0.45, 'sawtooth', 0.09, 0.06);
      } else {
        this._tone(392, 360, 0.18, 'triangle', 0.13, 0);
      }
    }

    playBoost(tier) {
      const t = tier || 1;
      this._tone(240 + t * 80, 620 + t * 140, 0.28 + t * 0.06, 'sawtooth', 0.09, 0);
      this._tone(480 + t * 110, 920 + t * 160, 0.24, 'triangle', 0.08, 0.03);
    }

    playItemPickup() {
      this._tone(587.33, 587.33, 0.09, 'sine', 0.11, 0);
      this._tone(880, 1174.66, 0.16, 'triangle', 0.11, 0.07);
    }

    playItemUse(itemType) {
      if (itemType === 'turbo') {
        this.playBoost(3);
      } else if (itemType === 'rocket') {
        this._tone(740, 220, 0.24, 'sawtooth', 0.1, 0);
      } else if (itemType === 'urchin') {
        this._tone(320, 160, 0.15, 'square', 0.08, 0);
      } else if (itemType === 'shield') {
        this._tone(440, 660, 0.18, 'sine', 0.11, 0);
        this._tone(660, 990, 0.22, 'triangle', 0.1, 0.08);
      }
    }

    playBump() {
      this._tone(135, 55, 0.11, 'square', 0.08, 0);
    }

    playSpinout() {
      this._tone(420, 140, 0.28, 'sawtooth', 0.11, 0);
      this._tone(310, 110, 0.32, 'triangle', 0.1, 0.08);
    }

    playLap(isFinal) {
      if (isFinal) {
        this._tone(587.33, 587.33, 0.12, 'triangle', 0.13, 0);
        this._tone(783.99, 783.99, 0.12, 'triangle', 0.13, 0.1);
        this._tone(1046.5, 1174.66, 0.3, 'sawtooth', 0.1, 0.2);
      } else {
        this._tone(523.25, 523.25, 0.11, 'triangle', 0.11, 0);
        this._tone(783.99, 783.99, 0.22, 'triangle', 0.11, 0.1);
      }
    }

    playFinish(won) {
      const notes = won
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [440, 523.25, 659.25, 587.33];
      notes.forEach((n, idx) => {
        this._tone(n, n, 0.24, 'triangle', 0.12, idx * 0.11);
      });
    }
  }

  LGP.AudioEngine = AudioEngine;
})(window);
