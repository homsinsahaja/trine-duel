// Synthesised WebAudio sounds for TRINE DUEL: no audio files, every effect
// is a few oscillators. Created lazily on first user gesture; M toggles mute.

let ctx = null;
let muted = false;

function ensureCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function tone(freq, { type = 'sine', dur = 0.16, gain = 0.14, delay = 0, slide = 0 } = {}) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst({ dur = 0.12, gain = 0.1, delay = 0, freq = 1400 } = {}) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const amp = ac.createGain();
  amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

// A soft card snap: filtered noise plus a low thock.
export const sfx = {
  select() { tone(660, { type: 'triangle', dur: 0.07, gain: 0.06 }); },
  play() { noiseBurst({ dur: 0.09, gain: 0.12, freq: 2200 }); tone(180, { type: 'triangle', dur: 0.1, gain: 0.1 }); },
  foePlay() { noiseBurst({ dur: 0.09, gain: 0.09, freq: 1500 }); tone(140, { type: 'triangle', dur: 0.1, gain: 0.08 }); },
  discard() { noiseBurst({ dur: 0.14, gain: 0.08, freq: 900 }); tone(320, { dur: 0.12, gain: 0.05, slide: -140 }); },
  draw() { noiseBurst({ dur: 0.07, gain: 0.05, freq: 3000 }); },
  clashWin() { tone(523, { type: 'triangle', dur: 0.18, gain: 0.12 }); tone(784, { type: 'triangle', dur: 0.24, gain: 0.12, delay: 0.09 }); },
  clashLose() { tone(220, { type: 'sawtooth', dur: 0.22, gain: 0.05, slide: -80 }); noiseBurst({ dur: 0.16, gain: 0.1, freq: 500 }); },
  clashTie() { tone(392, { type: 'triangle', dur: 0.16, gain: 0.08 }); },
  hurt() { tone(110, { type: 'square', dur: 0.2, gain: 0.06, slide: -40 }); },
  combo() { [880, 1108, 1318].forEach((f, i) => tone(f, { type: 'sine', dur: 0.14, gain: 0.07, delay: i * 0.06 })); },
  denied() { tone(160, { type: 'square', dur: 0.09, gain: 0.05 }); },
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.34, gain: 0.13, delay: i * 0.13 })); },
  dirge() { [392, 330, 262, 196].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.4, gain: 0.11, delay: i * 0.17 })); },
};
