// Ambient sound for every scene, generated live with the Web Audio API (no audio files).
// Browsers only allow sound after a click or key press, so nothing plays until the visitor
// interacts (in Scene 001 that is the CLICK TO ENTER of the intro). A SOUND button in the
// side panel mutes and unmutes; the choice is remembered between scenes.
//
//   startAmbience('003')       once, at the top of a scene
//   cue('clunk', 0.8)          a one-off event, fired by the scene's animation
//   level('shuttle', 0.6)      a continuous value (0..1), set every frame

type SceneId = '001' | '002' | '003' | '004' | '005' | '006';

let ctx: AudioContext | null = null;
let master: GainNode, dry: GainNode, send: GainNode;
let sceneId: SceneId = '001';
let muted = false;
try { muted = localStorage.getItem('cwMuted') === '1'; } catch { /* storage unavailable */ }
const cues: Record<string, (s: number) => void> = {};
const levels: Record<string, (v: number) => void> = {};
const VOLUME = 0.9;

export function cue(name: string, strength = 1) { if (ctx && cues[name]) cues[name](strength); }
export function level(name: string, v: number) { if (ctx && levels[name]) levels[name](v); }

export function startAmbience(id: SceneId) {
  sceneId = id;
  const go = () => boot();
  addEventListener('pointerdown', go, { once: true });
  addEventListener('keydown', go, { once: true });
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) void ctx.suspend(); else void ctx.resume(); });
  addButton();
}

function addButton() {
  const aside = document.querySelector('aside'); if (!aside) return;
  const b = document.createElement('button'); b.type = 'button'; b.id = 'sound';
  const label = () => { b.textContent = muted ? 'SOUND OFF' : 'SOUND ON'; };
  label();
  b.addEventListener('click', () => {
    muted = !muted; label();
    try { localStorage.setItem('cwMuted', muted ? '1' : '0'); } catch { /* ignore */ }
    boot();
    if (ctx) master.gain.setTargetAtTime(muted ? 0 : VOLUME, ctx.currentTime, 0.3);
  });
  const hide = aside.querySelector('#hide');
  aside.insertBefore(b, hide);
}

function boot() {
  if (ctx) return;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  dry = ctx.createGain(); dry.connect(master);
  send = ctx.createGain();
  BUILD[sceneId]();
  master.gain.setTargetAtTime(muted ? 0 : VOLUME, ctx.currentTime, 1.2);   // slow fade in
}

// ---------------------------------------------------------------- building blocks
const A = () => ctx!;
const now = () => A().currentTime;
let noiseCache: Record<string, AudioBuffer> = {};
function noise(kind: 'white' | 'pink' | 'brown') {
  if (noiseCache[kind]) return noiseCache[kind];
  const len = A().sampleRate * 6, buf = A().createBuffer(2, len, A().sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w * 0.5;
      else if (kind === 'pink') { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.11; }
      else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    }
  }
  return (noiseCache[kind] = buf);
}
function reverb(seconds: number, mix: number) {
  const len = Math.floor(A().sampleRate * seconds), buf = A().createBuffer(2, len, A().sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  const cv = A().createConvolver(); cv.buffer = buf;
  const g = A().createGain(); g.gain.value = mix;
  send.connect(cv).connect(g).connect(master);
}
// an output with its own level, pan and reverb amount
function out(gain: number, rev = 0.3, pan = 0) {
  const g = A().createGain(); g.gain.value = gain;
  const p = A().createStereoPanner(); p.pan.value = pan;
  g.connect(p); p.connect(dry);
  if (rev > 0) { const r = A().createGain(); r.gain.value = rev; p.connect(r).connect(send); }
  return g;
}
function lfo(param: AudioParam, rate: number, depth: number) {
  const o = A().createOscillator(); o.frequency.value = rate; const g = A().createGain(); g.gain.value = depth;
  o.connect(g).connect(param); o.start(now() + Math.random() * 0.1);
}
function bed(kind: 'white' | 'pink' | 'brown', type: BiquadFilterType, f: number, q: number, gain: number, rev = 0.2, mod?: { rate: number; depth: number; gainRate?: number; gainDepth?: number }) {
  const s = A().createBufferSource(); s.buffer = noise(kind); s.loop = true; s.loopStart = Math.random();
  const fl = A().createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const o = out(gain, rev);
  s.connect(fl).connect(o); s.start();
  if (mod) { lfo(fl.frequency, mod.rate, mod.depth); if (mod.gainRate) lfo(o.gain, mod.gainRate, mod.gainDepth ?? gain * 0.5); }
  return { filter: fl, gain: o };
}
function drone(freq: number, gain: number, type: OscillatorType = 'sine', rev = 0.3, lp = 0) {
  const o = A().createOscillator(); o.type = type; o.frequency.value = freq;
  const g = out(gain, rev);
  if (lp) { const f = A().createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f).connect(g); } else o.connect(g);
  lfo(o.detune, 0.05 + Math.random() * 0.05, 6);
  o.start();
  return { osc: o, gain: g };
}
// a struck metal object: inharmonic partials with exponential decay, plus a click
function metal(freq: number, decay: number, gain: number, rev = 0.5, pan = (Math.random() - 0.5) * 0.6) {
  const t = now(), o = out(1, rev, pan);
  for (const [r, a] of [[1, 1], [2.76, 0.55], [5.4, 0.3], [8.93, 0.15]] as const) {
    const s = A().createOscillator(); s.frequency.value = freq * r * (1 + (Math.random() - 0.5) * 0.01);
    const g = A().createGain(); g.gain.setValueAtTime(gain * a, t); g.gain.exponentialRampToValueAtTime(0.0001, t + decay / Math.sqrt(r));
    s.connect(g).connect(o); s.start(t); s.stop(t + decay + 0.1);
  }
  burst(freq * 3, 2, gain * 0.6, 0.02, rev, pan);
}
// a short filtered noise burst
function burst(f: number, q: number, gain: number, dur: number, rev = 0.3, pan = 0, kind: 'white' | 'pink' | 'brown' = 'white', attack = 0.002) {
  const t = now(), s = A().createBufferSource(); s.buffer = noise(kind); s.loopStart = 0;
  const fl = A().createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = q;
  const g = A().createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
  s.connect(fl).connect(g).connect(out(1, rev, pan)); s.start(t, Math.random() * 4); s.stop(t + attack + dur + 0.05);
  return fl;
}
// a long swell of filtered noise (distant traffic, a train, a grinding stone)
function swell(kind: 'white' | 'pink' | 'brown', f: number, q: number, gain: number, attack: number, hold: number, release: number, rev = 0.4, pan = 0, fTo?: number) {
  const t = now(), s = A().createBufferSource(); s.buffer = noise(kind); s.loop = true;
  const fl = A().createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (fTo) fl.frequency.linearRampToValueAtTime(fTo, t + attack + hold + release);
  const g = A().createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.setValueAtTime(gain, t + attack + hold); g.gain.linearRampToValueAtTime(0.0001, t + attack + hold + release);
  s.connect(fl).connect(g).connect(out(1, rev, pan)); s.start(t); s.stop(t + attack + hold + release + 0.1);
}
function drip(gain = 0.05) {
  const t = now(), o = A().createOscillator(), g = A().createGain();
  const f = 900 + Math.random() * 900;
  o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.07);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g).connect(out(1, 0.9, (Math.random() - 0.5) * 1.4)); o.start(t); o.stop(t + 0.15);
}
// a slow creak: a filtered sawtooth bending in pitch
function creak(f0: number, f1: number, dur: number, gain: number, rev = 0.5) {
  const t = now(), o = A().createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + dur);
  const fl = A().createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = f0 * 3; fl.Q.value = 6;
  const g = A().createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  lfo(o.frequency, 23, f0 * 0.04);
  o.connect(fl).connect(g).connect(out(1, rev, (Math.random() - 0.5))); o.start(t); o.stop(t + dur + 0.1);
}
// run fn at random intervals between a and b seconds
function every(a: number, b: number, fn: () => void, first = a) {
  const tick = () => { if (!document.hidden) fn(); setTimeout(tick, (a + Math.random() * (b - a)) * 1000); };
  setTimeout(tick, first * 1000);
}

// ---------------------------------------------------------------- the six soundscapes
const BUILD: Record<SceneId, () => void> = {
  // 001 THE HALL: a vast concrete room. Sub-bass rumble, the air moving, water dripping somewhere
  // far off, a faint electrical buzz from the corridor lamp; the eye's steel lids clack shut.
  '001': () => {
    reverb(6, 0.9);
    bed('brown', 'lowpass', 110, 0.7, 0.55, 0.1, { rate: 0.03, depth: 30, gainRate: 0.05, gainDepth: 0.15 });
    drone(43.65, 0.06, 'sine', 0.2); drone(65.4, 0.025, 'sine', 0.2);
    bed('pink', 'bandpass', 700, 0.6, 0.035, 0.6, { rate: 0.04, depth: 300, gainRate: 0.07, gainDepth: 0.02 });
    drone(100, 0.006, 'sawtooth', 0.6, 900);
    every(1.5, 6, () => drip(0.03 + Math.random() * 0.03), 2);
    cues.blink = (s) => {
      metal(95, 0.9, 0.07 * s, 0.7, 0);
      const t = now(), o = A().createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(170, t + 0.22);
      const f = A().createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
      const g = A().createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03 * s, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(f).connect(g).connect(out(1, 0.6)); o.start(t); o.stop(t + 0.3);
    };
  },
  // 002 THE CLOCK: wind across a cliff-top megastructure, banners snapping, and the stuck clock
  // ticking and clunking as its minute hand keeps failing to move.
  '002': () => {
    reverb(4, 0.7);
    bed('pink', 'bandpass', 380, 0.7, 0.22, 0.2, { rate: 0.07, depth: 220, gainRate: 0.09, gainDepth: 0.12 });
    bed('brown', 'lowpass', 220, 0.6, 0.35, 0.1, { rate: 0.05, depth: 80, gainRate: 0.06, gainDepth: 0.2 });
    every(3, 9, () => {                                     // banners flapping in a gust
      const n = 3 + Math.floor(Math.random() * 6), pan = (Math.random() - 0.5) * 1.4;
      for (let i = 0; i < n; i++) setTimeout(() => burst(260 + Math.random() * 200, 1.2, 0.08, 0.06 + Math.random() * 0.05, 0.3, pan, 'pink'), i * (70 + Math.random() * 60));
    }, 2);
    cues.tick = (s) => metal(1500, 0.12, 0.03 * s, 0.5, 0);
    cues.clunk = (s) => { metal(180, 1.6, 0.16 * s, 0.9, 0); burst(120, 1, 0.12 * s, 0.15, 0.6, 0, 'brown'); };
  },
  // 003 THE SHAFT: a deep electrical hum from the light strips, the lift motor whining slowly
  // upward, water dripping down the walls, and the seized wheel juddering and grinding.
  '003': () => {
    reverb(7, 1.0);
    bed('brown', 'lowpass', 90, 0.7, 0.45, 0.1, { rate: 0.02, depth: 20 });
    drone(55, 0.05); drone(110, 0.012); drone(120, 0.008, 'sawtooth', 0.4, 420);
    const lift = drone(176, 0.012, 'triangle', 0.5); lfo(lift.osc.frequency, 0.13, 3);
    every(1.2, 1.8, () => metal(2400, 0.05, 0.006, 0.4, 0.3), 1);   // the lift's gear clicking along
    every(2, 7, () => drip(0.025 + Math.random() * 0.03), 3);
    cues.tick = (s) => metal(900, 0.15, 0.03 * s, 0.6);
    cues.clunk = (s) => metal(150, 1.4, 0.13 * s, 1.0, 0);
    cues.grind = (s) => { swell('white', 280, 3, 0.07 * s, 0.05, 0.25, 0.4, 0.7, 0, 180); metal(120, 1.8, 0.15 * s, 1.0, 0); };
  },
  // 004 THE CRESCENT: the data wall's mains hum and soft blips, a thin wind, and the shuttle
  // rushing overhead between the towers.
  '004': () => {
    reverb(5, 0.8);
    bed('pink', 'bandpass', 500, 0.6, 0.05, 0.3, { rate: 0.05, depth: 200, gainRate: 0.07, gainDepth: 0.03 });
    bed('brown', 'lowpass', 120, 0.7, 0.25, 0.1);
    drone(50, 0.012, 'sawtooth', 0.3, 300); drone(100, 0.006, 'sine');
    const notes = [1760, 2093, 2349, 2637, 3136];
    every(0.4, 2.2, () => {
      const t = now(), o = A().createOscillator(), g = A().createGain(); o.type = 'sine'; o.frequency.value = notes[Math.floor(Math.random() * notes.length)];
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.008, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g).connect(out(1, 0.7, (Math.random() - 0.5) * 1.6)); o.start(t); o.stop(t + 0.2);
    }, 1);
    const rush = bed('brown', 'lowpass', 80, 0.8, 0, 0.5);
    const whine = drone(220, 0, 'sine', 0.5);
    levels.shuttle = (v) => {
      const t = now();
      rush.gain.gain.setTargetAtTime(0.5 * v, t, 0.3); rush.filter.frequency.setTargetAtTime(80 + 520 * v, t, 0.3);
      whine.gain.gain.setTargetAtTime(0.012 * v, t, 0.3); whine.osc.frequency.setTargetAtTime(180 + 260 * v, t, 0.3);
    };
  },
  // 005 THE DRY HARBOUR: open, foggy air, a distant foghorn over the empty canal, the Ferris
  // wheel creaking, a train rumbling over the viaduct, and the stone bust grinding its eyes open.
  '005': () => {
    reverb(5, 0.8);
    bed('pink', 'bandpass', 320, 0.6, 0.16, 0.3, { rate: 0.05, depth: 160, gainRate: 0.06, gainDepth: 0.08 });
    bed('brown', 'lowpass', 160, 0.7, 0.25, 0.1);
    every(35, 70, () => {                                   // foghorn
      const t = now();
      for (const [f, a] of [[73, 0.05], [110, 0.025]] as const) {
        const o = A().createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
        const fl = A().createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 380;
        const g = A().createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a, t + 1.2); g.gain.setValueAtTime(a, t + 3.5); g.gain.linearRampToValueAtTime(0.0001, t + 5.5);
        o.connect(fl).connect(g).connect(out(1, 1.0, -0.3)); o.start(t); o.stop(t + 5.6);
      }
    }, 8);
    every(7, 16, () => creak(180 + Math.random() * 60, 150 + Math.random() * 40, 1.2 + Math.random(), 0.02), 4);
    every(30, 55, () => swell('brown', 90, 0.8, 0.3, 4, 5, 6, 0.4, 0.5, 140), 12);   // train on the viaduct
    cues.stone = () => { swell('brown', 70, 1, 0.45, 3, 7, 4, 0.9, 0, 50); const sub = drone(32, 0, 'sine', 0.5); const t = now(); sub.gain.gain.linearRampToValueAtTime(0.08, t + 3); sub.gain.gain.linearRampToValueAtTime(0, t + 14); sub.osc.stop(t + 14.5); };
  },
  // 006 THE BLUE HOUR: a quiet room. The city outside muffled by snow, the faint hum of the
  // building, a heating pipe ticking now and then, a car passing far below.
  '006': () => {
    reverb(1.3, 0.35);
    bed('brown', 'lowpass', 170, 0.7, 0.18, 0.05, { rate: 0.03, depth: 40, gainRate: 0.04, gainDepth: 0.05 });
    bed('pink', 'bandpass', 1400, 0.8, 0.008, 0.2, { rate: 0.06, depth: 500, gainRate: 0.05, gainDepth: 0.005 });
    drone(60, 0.004, 'sine', 0.1);
    every(8, 22, () => { const n = 1 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) setTimeout(() => metal(2600 + Math.random() * 600, 0.06, 0.012, 0.4, -0.6), i * 180); }, 5);
    every(14, 32, () => { const p = Math.random() < 0.5 ? -0.8 : 0.8; swell('brown', 200, 0.7, 0.12, 3, 1, 4, 0.1, p, 120); }, 6);
  },
};
