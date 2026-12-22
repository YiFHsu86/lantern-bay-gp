// Synthesised sound: engine hum pitched by speed, countdown beeps, pickup
// chime, boost whoosh, bump thud and a little finish fanfare. Everything is
// WebAudio oscillators/noise made in code; it starts on the first user
// gesture (browser policy) and M mutes.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // engine: two detuned saws through a lowpass, gain follows throttle
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 900;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter); this.engineOsc2.connect(filter);
    filter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();
  }

  engine(speedPct, throttle, boosting) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const base = 55 + speedPct * 165 + (boosting ? 38 : 0);
    this.engineOsc.frequency.setTargetAtTime(base, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(base * 1.5 + 3, t, 0.05);
    this.engineGain.gain.setTargetAtTime(throttle ? 0.05 + speedPct * 0.035 : 0.018, t, 0.09);
  }

  tone(freq, dur, type = 'sine', vol = 0.22, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  noise(dur, vol = 0.2, freq = 1200, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = 0.8;
    const gain = this.ctx.createGain(); gain.gain.value = vol;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t0);
  }

  beep(final) { this.tone(final ? 880 : 440, final ? 0.55 : 0.22, 'square', 0.16); }
  pickup() { this.tone(784, 0.12, 'sine', 0.2); this.tone(1175, 0.2, 'sine', 0.2, null, 0.09); }
  boost() { this.noise(0.55, 0.22, 900); this.tone(220, 0.5, 'sawtooth', 0.08, 660); }
  shield() { this.tone(523, 0.3, 'triangle', 0.2, 784); }
  ink() { this.noise(0.3, 0.18, 500); this.tone(300, 0.3, 'sine', 0.14, 120); }
  bump() { this.noise(0.16, 0.26, 240); this.tone(90, 0.18, 'sine', 0.3, 55); }
  drift() { this.noise(0.25, 0.07, 2400); }
  lap() { this.tone(659, 0.14, 'triangle', 0.2); this.tone(988, 0.24, 'triangle', 0.2, null, 0.12); }
  fanfare(win) {
    const notes = win ? [523, 659, 784, 1047, 784, 1047] : [392, 370, 349, 330];
    notes.forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.22, null, i * 0.16));
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
