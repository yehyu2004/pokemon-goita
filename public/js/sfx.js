// WebAudio 合成音效（無音檔依賴）
let ctx = null;
let muted = false;

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function setMuted(v) { muted = v; }
export function isMuted() { return muted; }

function noise(dur, { freq = 3000, q = 1, gain = 0.3, type = 'bandpass' } = {}) {
  const c = ac();
  const len = Math.max(1, (dur * c.sampleRate) | 0);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.value = gain;
  src.connect(f).connect(g).connect(c.destination);
  src.start();
}
function tone(freq, dur, { gain = 0.12, type = 'triangle', at = 0, slide = 0 } = {}) {
  const c = ac();
  const o = c.createOscillator(); o.type = type;
  const t = c.currentTime + at;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  unlock() { try { ac(); } catch (e) {} },
  click()  { if (muted) return; tone(1400, 0.06, { gain: 0.06, type: 'square' }); },
  dealTick(){ if (muted) return; noise(0.03, { freq: 5200, gain: 0.1 }); },
  snap()   { if (muted) return; noise(0.06, { freq: 2400, q: 2, gain: 0.5 }); tone(340, 0.07, { gain: 0.14, type: 'square', slide: -180 }); },
  whoosh() { if (muted) return; noise(0.18, { freq: 1200, gain: 0.12 }); },
  pass()   { if (muted) return; tone(190, 0.14, { gain: 0.16, type: 'sine', slide: -90 }); },
  error()  { if (muted) return; tone(220, 0.16, { gain: 0.12, type: 'sawtooth', slide: -60 }); },
  declare(){ if (muted) return; tone(660, 0.12, { gain: 0.12 }); tone(880, 0.16, { gain: 0.12, at: 0.1 }); },
  agari() {
    if (muted) return;
    noise(0.1, { freq: 3000, gain: 0.3 });
    [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, { gain: 0.13, at: i * 0.09 }));
  },
  win() {
    if (muted) return;
    [523, 587, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.4, { gain: 0.13, at: i * 0.12 }));
  },
};
