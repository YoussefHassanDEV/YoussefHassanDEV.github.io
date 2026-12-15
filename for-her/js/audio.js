// Tiny synthesised sound effects: no audio files needed.
let ctx = null, master = null;

export const sfx = {
  on: true,
  unlock() {
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createGain();
        master.gain.value = 0.5;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume();
    } catch { ctx = null; }
  },
  tone(freq, at = 0, dur = 0.6, type = 'sine', vol = 0.18) {
    if (!this.on || !ctx) return;
    const t0 = ctx.currentTime + at;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  },
  // Rising arpeggio when a flower is found.
  chime() { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => { this.tone(f, i * 0.08, 1.3, 'sine', 0.14); this.tone(f * 2, i * 0.08, 0.6, 'triangle', 0.03); }); },
  // Little pluck when a heart is collected; pitch climbs with the count.
  pop(step = 0) { const f = 660 * Math.pow(2, (step % 12) / 12); this.tone(f, 0, 0.25, 'triangle', 0.13); this.tone(f * 1.5, 0.04, 0.3, 'sine', 0.06); },
  jump() { this.tone(392, 0, 0.18, 'sine', 0.06); this.tone(587, 0.05, 0.2, 'sine', 0.05); },
  firework() {
    if (!this.on || !ctx) return;
    const t0 = ctx.currentTime;
    const len = 0.6, buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = buf; f.type = 'lowpass'; f.frequency.value = 900 + Math.random() * 800; g.gain.value = 0.35;
    s.connect(f).connect(g).connect(master);
    s.start(t0);
    this.tone(1200 + Math.random() * 900, 0.05, 0.9, 'sine', 0.03);
  },
  sweep(f0, f1, dur, type = 'sine', vol = 0.15) {
    if (!this.on || !ctx) return;
    const t0 = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.8);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  },
  boing() { this.sweep(160, 720, 0.35, 'sine', 0.2); this.sweep(320, 1100, 0.3, 'triangle', 0.05); },
  land() { this.sweep(180, 70, 0.16, 'sine', 0.12); },
  gate() { [392, 523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, i * 0.12, 1.2, 'triangle', 0.08)); },
  // A small synthesised "mew": a gliding nasal tone.
  meow(pitch = 1) {
    if (!this.on || !ctx) return;
    const t0 = ctx.currentTime, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(520 * pitch, t0);
    o.frequency.linearRampToValueAtTime(820 * pitch, t0 + 0.12);
    o.frequency.linearRampToValueAtTime(480 * pitch, t0 + 0.45);
    f.type = 'bandpass'; f.Q.value = 6;
    f.frequency.setValueAtTime(900, t0); f.frequency.linearRampToValueAtTime(1600, t0 + 0.15); f.frequency.linearRampToValueAtTime(1000, t0 + 0.45);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
    o.connect(f).connect(g).connect(master);
    o.start(t0); o.stop(t0 + 0.55);
  },
  // Soft purr: low rumbling tone, gently pulsing.
  purr() {
    if (!this.on || !ctx) return;
    const t0 = ctx.currentTime, o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = 28;
    f.type = 'lowpass'; f.frequency.value = 220;
    lfo.frequency.value = 2.2; lg.gain.value = 0.08;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.2); g.gain.setValueAtTime(0.12, t0 + 1.4); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.2);
    lfo.connect(lg).connect(g.gain);
    o.connect(f).connect(g).connect(master);
    o.start(t0); lfo.start(t0); o.stop(t0 + 2.3); lfo.stop(t0 + 2.3);
  },
  // Gentle rain: looping filtered noise.
  rain(on) {
    if (!ctx) return;
    if (on && !this._rain && this.on) {
      const len = 2, buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = buf; s.loop = true; f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.6;
      g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.09, ctx.currentTime + 2);
      s.connect(f).connect(g).connect(master); s.start();
      this._rain = { s, g };
    } else if (!on && this._rain) {
      const { s, g } = this._rain; this._rain = null;
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 2); s.stop(ctx.currentTime + 2.1);
    }
  },
  fanfare() { [[523.25, 0], [659.25, 0.18], [783.99, 0.36], [1046.5, 0.6], [987.77, 0.9], [1046.5, 1.1]].forEach(([f, t]) => { this.tone(f, t, 0.9, 'triangle', 0.09); this.tone(f / 2, t, 0.9, 'sine', 0.06); }); },
};
