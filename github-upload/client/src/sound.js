// WebAudio 合成音效（無需音檔）
let ctx;
function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(freq, dur, type = 'sine', vol = 0.2, delay = 0) {
  try {
    const c = ac();
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    const t = c.currentTime + delay;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur);
  } catch { /* ignore */ }
}
function clack() {
  try {
    const c = ac();
    const len = 0.06;
    const buf = c.createBuffer(1, c.sampleRate * len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 4);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 2200;
    const g = c.createGain(); g.gain.value = 0.8;
    src.connect(f).connect(g).connect(c.destination);
    src.start();
  } catch { /* ignore */ }
}

export const sfx = {
  discard: clack,
  claim: () => { clack(); tone(520, 0.15, 'triangle', 0.15, 0.05); },
  kong: () => { clack(); tone(440, 0.12, 'square', 0.08, 0.05); tone(660, 0.18, 'square', 0.08, 0.15); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 'triangle', 0.18, i * 0.12)),
  turn: () => tone(880, 0.08, 'sine', 0.08),
  draw: () => tone(300, 0.4, 'sine', 0.12),
  dice: () => {
    [0, 0.055, 0.115, 0.185, 0.265, 0.36, 0.47].forEach((d, i) => {
      setTimeout(() => clack(), d * 1000);
      tone(900 + (i % 3) * 180, 0.045, 'triangle', 0.1, d);
    });
  },
};
