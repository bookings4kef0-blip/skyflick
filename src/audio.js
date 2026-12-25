// All sound is synthesized with the Web Audio API: no audio files, nothing to license,
// and it works offline. The live context starts on the first click (autoplay rules).
//
// Capture mode (used only to record the demo video frame by frame) logs every sound
// with its game-clock time instead of playing it, then renders the whole log with an
// OfflineAudioContext so the video's audio matches the frames exactly.

let ctx = null;
let master = null;
let capture = false;
const log = [];

export function setCaptureMode(on) {
  capture = on;
}

export function unlockAudio() {
  if (capture) return;
  if (!ctx) {
    const AC = window.AudioContext || window['webkitAudioContext'];   // older Safari
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function tone(ac, out, at, { freq = 440, to = null, type = 'sine', dur = 0.12, vol = 0.6, delay = 0 }) {
  const t0 = at + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(out);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

// Pentatonic steps so a rising combo always sounds musical.
const STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];

const SOUNDS = {
  hit: (combo) => {
    const n = STEPS[Math.min(Math.max(combo, 1) - 1, STEPS.length - 1)];
    const f = 523.25 * Math.pow(2, n / 12);
    return [{ freq: f, type: 'triangle', dur: 0.14, vol: 0.55 }, { freq: f * 2, type: 'sine', dur: 0.08, vol: 0.18 }];
  },
  miss: () => [{ freq: 180, to: 90, type: 'sine', dur: 0.16, vol: 0.4 }],
  decoy: () => [{ freq: 140, to: 70, type: 'sawtooth', dur: 0.28, vol: 0.3 }],
  expire: () => [{ freq: 300, to: 220, type: 'sine', dur: 0.1, vol: 0.15 }],
  tick: (last) => [{ freq: last ? 880 : 440, type: 'square', dur: last ? 0.3 : 0.1, vol: 0.25 }],
  stage: () => [{ freq: 392, type: 'triangle', dur: 0.12, vol: 0.4 }, { freq: 587, type: 'triangle', dur: 0.16, vol: 0.4, delay: 0.1 }],
  end: () => [523, 659, 784, 1047].map((f, i) => ({ freq: f, type: 'triangle', dur: 0.25, vol: 0.4, delay: i * 0.11 })),
};

function play(name, arg, clock) {
  if (capture) {
    log.push({ t: clock, name, arg });
    return;
  }
  if (!ctx) return;
  for (const spec of SOUNDS[name](arg)) tone(ctx, master, ctx.currentTime, spec);
}

export const sfxHit = (combo, clock) => play('hit', combo, clock);
export const sfxMiss = (clock) => play('miss', null, clock);
export const sfxDecoy = (clock) => play('decoy', null, clock);
export const sfxExpire = (clock) => play('expire', null, clock);
export const sfxTick = (last, clock) => play('tick', last, clock);
export const sfxStage = (clock) => play('stage', null, clock);
export const sfxEnd = (clock) => play('end', null, clock);

// Render the capture log to a 16-bit stereo WAV (base64), from clock t0 for `seconds`.
export async function renderCaptureWav(t0, seconds, rate = 44100) {
  const off = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const out = off.createGain();
  out.gain.value = 0.35;
  out.connect(off.destination);
  for (const e of log) {
    const at = e.t - t0;
    if (at < 0 || at > seconds) continue;
    for (const spec of SOUNDS[e.name](e.arg)) tone(off, out, at, spec);
  }
  const buf = await off.startRendering();
  const n = buf.length, L = buf.getChannelData(0), R = buf.getChannelData(1);
  const bytes = new DataView(new ArrayBuffer(44 + n * 4));
  const w = (o, s) => [...s].forEach((c, i) => bytes.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  bytes.setUint32(4, 36 + n * 4, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  bytes.setUint32(16, 16, true);
  bytes.setUint16(20, 1, true);
  bytes.setUint16(22, 2, true);
  bytes.setUint32(24, rate, true);
  bytes.setUint32(28, rate * 4, true);
  bytes.setUint16(32, 4, true);
  bytes.setUint16(34, 16, true);
  w(36, 'data');
  bytes.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) {
    bytes.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true);
    bytes.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true);
  }
  let bin = '';
  const u8 = new Uint8Array(bytes.buffer);
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(bin);
}
