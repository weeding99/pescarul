/**
 * Lightweight Web Audio API sound effects synthesizer.
 * Produces real-time fishing splashes, stone impacts, frog croaks, thunder,
 * boat horn, chimes, and catch fanfares without external audio asset failures.
 */
export class SFXManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 0.45;
    this.lastPlayedAt = new Map();
  }

  _ensureCtx() {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    this._ensureCtx();
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol)));
  }

  play(name) {
    const ctx = this._ensureCtx();
    if (!ctx || this.muted) return;

    const nowMs = performance.now();
    const prevMs = this.lastPlayedAt.get(name) || 0;
    if (nowMs - prevMs < 85) return; // Prevent Web Audio saturation on 100-event bursts
    this.lastPlayedAt.set(name, nowMs);

    try {
      switch (name) {
        case 'cast':
          this._tone(420, 180, 0.18, 'sine', 0.18);
          break;
        case 'catch':
        case 'fanfare':
          this._chord([523.25, 659.25, 783.99, 1046.5], 0.36, 'triangle');
          break;
        case 'bait_chime':
        case 'dedication_chime':
        case 'counteraction':
          this._chord([587.33, 880], 0.25, 'sine');
          break;
        case 'powerup':
          this._tone(330, 660, 0.28, 'triangle', 0.22);
          break;
        case 'stone_splash':
          this._noiseBurst(0.22, 650);
          break;
        case 'frog_croak':
          this._tone(165, 115, 0.14, 'sawtooth', 0.16);
          setTimeout(() => this._tone(175, 125, 0.14, 'sawtooth', 0.15), 160);
          break;
        case 'thunder':
          this._noiseBurst(0.95, 180);
          break;
        case 'rain':
        case 'wind':
          this._noiseBurst(0.45, 900);
          break;
        case 'boat_horn':
          this._tone(145, 140, 0.55, 'sawtooth', 0.18);
          break;
        default:
          this._tone(440, 520, 0.12, 'sine', 0.1);
      }
    } catch {
      // Isolate audio errors
    }
  }

  _tone(f0, f1, dur, type, gainVal) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);

    const g = gainVal * this.volume;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(g, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  _chord(freqs, dur, type) {
    freqs.forEach((f, idx) => {
      setTimeout(() => {
        if (this.ctx) this._tone(f, f, dur, type, 0.14);
      }, idx * 70);
    });
  }

  _noiseBurst(dur, cutoffHz) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const sampleCount = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.45));
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoffHz;

    const gain = ctx.createGain();
    gain.gain.value = 0.28 * this.volume;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }
}
