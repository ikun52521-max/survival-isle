// Tiny synthesized sounds for Survival Isle: no audio files, everything is
// a WebAudio oscillator shaped in code. Silent until the player first
// interacts (browsers require a gesture), and mutable with M.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext ?? window.webkitAudioContext;
        this.ctx = new AC();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, dur, type = 'sine', vol = 0.08, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  chop() {
    this.tone(190, 0.09, 'triangle', 0.12, 90);
  }

  pickup() {
    this.tone(660, 0.08, 'sine', 0.07, 990);
  }

  eat() {
    this.tone(420, 0.1, 'sine', 0.08, 300);
    setTimeout(() => this.tone(520, 0.1, 'sine', 0.06, 380), 90);
  }

  craft() {
    this.tone(330, 0.12, 'triangle', 0.1, 520);
    setTimeout(() => this.tone(495, 0.14, 'triangle', 0.09, 660), 110);
  }

  hit() {
    this.tone(140, 0.12, 'square', 0.1, 70);
  }

  hurt() {
    this.tone(220, 0.22, 'sawtooth', 0.09, 90);
  }

  howl() {
    this.tone(620, 0.9, 'sine', 0.045, 380);
  }

  win() {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.35, 'triangle', 0.1), i * 160));
  }

  lose() {
    [392, 330, 262, 196].forEach((f, i) => setTimeout(() => this.tone(f, 0.4, 'triangle', 0.09), i * 200));
  }
}
