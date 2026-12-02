import type { AudioFrameData } from '../types';

const TAU = Math.PI * 2;

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * A deterministic, musical-looking spectrum used when no track is loaded.
 * Keeps template previews and the homepage alive without autoplay audio.
 */
export function syntheticFrame(time: number, bpm = 140): AudioFrameData {
  const beatPos = (time * bpm) / 60;
  const kickPhase = beatPos - Math.floor(beatPos);
  const kick = Math.exp(-kickPhase * 7.5);
  const snareStep = Math.floor(beatPos) % 4;
  const snareHit = snareStep === 1 || snareStep === 3 ? Math.exp(-kickPhase * 17) : 0;
  const hatPhase = beatPos * 2 - Math.floor(beatPos * 2);
  const hat = Math.exp(-hatPhase * 24);
  const sixteenth = beatPos * 4 - Math.floor(beatPos * 4);
  const tick = Math.exp(-sixteenth * 38);

  const spectrum = new Float32Array(64);
  for (let i = 0; i < 64; i++) {
    const lowBand = Math.exp(-i / 6.5);
    const midBand = Math.exp(-((i - 21) ** 2) / 95);
    const highBand = i > 30 ? Math.min(1, (i - 30) / 26) : 0;
    const shimmer = hash(i + Math.floor(time * 6) * 71) * 0.12;
    const air = i > 44 ? hash(i * 3.1 + Math.floor(beatPos * 8)) * 0.22 * (0.4 + hat) : 0;
    const v =
      0.035 +
      kick * lowBand * 1.05 +
      snareHit * midBand * 0.8 +
      hat * highBand * 0.55 +
      tick * highBand * 0.16 +
      shimmer * 0.45 +
      air;
    const wobble = 0.9 + 0.1 * Math.sin(time * 1.7 + i * 0.21);
    spectrum[i] = Math.max(0, Math.min(1, v * wobble));
  }

  const bass = Math.min(1, kick * 0.5 + 0.18);
  const low = Math.min(1, kick * 0.7 + bass * 0.4);
  const mid = Math.min(1, snareHit * 0.35 + 0.16 + hat * 0.08);
  const high = Math.min(1, hat * 0.7 + tick * 0.16 + 0.05);
  const volume = Math.min(1, 0.28 + kick * 0.4 + snareHit * 0.16 + hat * 0.07);

  return {
    time,
    spectrum,
    kick: Math.min(1, kick),
    bass,
    snare: Math.min(1, snareHit),
    low,
    mid,
    high,
    treble: high,
    volume,
    beat: Math.max(kick * 0.95, snareHit * 0.4),
  };
}

const noteHz = (semitonesFromA4: number) => 440 * Math.pow(2, semitonesFromA4 / 12);

/**
 * Offline render of a short, original trap-flavoured demo loop.
 * Created in the browser so the studio is usable with zero uploads.
 */
export async function renderDemoTrack(): Promise<AudioBuffer> {
  const sampleRate = 44100;
  const bpm = 140;
  const beat = 60 / bpm;
  const bars = 16;
  const duration = bars * 4 * beat + 2;
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * sampleRate), sampleRate);

  const master = ctx.createGain();
  master.gain.value = 0.82;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 12;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.18;
  master.connect(comp).connect(ctx.destination);

  // shared noise buffer
  const noiseLen = sampleRate * 2;
  const noise = ctx.createBuffer(1, noiseLen, sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) nd[i] = Math.random() * 2 - 1;

  const noiseSource = (offset = 0) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.loopStart = 0;
    src.start(offset, Math.random() * 1.5);
    return src;
  };

  const kick = (at: number, gain = 1) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, at);
    osc.frequency.exponentialRampToValueAtTime(42, at + 0.1);
    osc.frequency.exponentialRampToValueAtTime(34, at + 0.32);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.95 * gain, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.38);
    osc.connect(g).connect(master);
    osc.start(at);
    osc.stop(at + 0.42);

    const click = noiseSource(at);
    const cg = ctx.createGain();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    cg.gain.setValueAtTime(0.24 * gain, at);
    cg.gain.exponentialRampToValueAtTime(0.0001, at + 0.02);
    click.connect(hp).connect(cg).connect(master);
    click.stop(at + 0.03);
  };

  const snare = (at: number, gain = 1) => {
    const src = noiseSource(at);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1750;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32 * gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
    src.connect(bp).connect(g).connect(master);
    src.stop(at + 0.22);

    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(190, at);
    body.frequency.exponentialRampToValueAtTime(120, at + 0.1);
    bg.gain.setValueAtTime(0.18 * gain, at);
    bg.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
    body.connect(bg).connect(master);
    body.start(at);
    body.stop(at + 0.14);
  };

  const hat = (at: number, gain = 0.16, open = false) => {
    const src = noiseSource(at);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + (open ? 0.22 : 0.045));
    src.connect(hp).connect(g).connect(master);
    src.stop(at + (open ? 0.26 : 0.07));
  };

  const bass808 = (at: number, hz: number, len: number, gain = 0.5) => {
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const g = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 2.4);
    }
    shaper.curve = curve;
    osc.type = 'sine';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(hz * 2, at);
    osc.frequency.exponentialRampToValueAtTime(hz, at + 0.07);
    sub.frequency.setValueAtTime(hz, at);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + 0.012);
    env.gain.setValueAtTime(gain, at + len * 0.55);
    env.gain.exponentialRampToValueAtTime(0.0001, at + len);
    osc.connect(shaper);
    sub.connect(shaper);
    shaper.connect(g);
    g.gain.value = 0.5;
    g.connect(env).connect(master);
    osc.start(at);
    sub.start(at);
    osc.stop(at + len + 0.02);
    sub.stop(at + len + 0.02);
  };

  const pad = (at: number, hz: number, len: number, gain = 0.055) => {
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, at);
    lp.frequency.linearRampToValueAtTime(2200, at + len * 0.5);
    lp.frequency.linearRampToValueAtTime(700, at + len);
    lp.Q.value = 3;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.5);
    g.gain.linearRampToValueAtTime(0.0001, at + len);
    for (const detune of [-9, 0, 8]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = hz;
      osc.detune.value = detune;
      osc.connect(lp);
      osc.start(at);
      osc.stop(at + len + 0.05);
    }
    lp.connect(g).connect(master);
  };

  const roots = [-24, -17, -20, -22]; // A1, C2, G1, F1-ish
  const rootForBar = (bar: number) => noteHz(roots[bar % roots.length]);

  for (let bar = 0; bar < bars; bar++) {
    const t0 = bar * 4 * beat;
    const root = rootForBar(bar);
    const intensity = bar < 2 ? 0.55 : bar < 14 ? 1 : 0.7;

    pad(t0, root * 2, 4 * beat, 0.05 * intensity);

    // kick pattern: 1, 1-and, 3; add turnarounds
    kick(t0, intensity);
    kick(t0 + beat * 1.75, intensity * 0.8);
    kick(t0 + beat * 2.5, intensity * 0.9);
    if (bar % 4 === 3) kick(t0 + beat * 3.5, intensity * 0.7);

    // snare on 2 and 4
    snare(t0 + beat, intensity);
    snare(t0 + beat * 3, intensity);

    // 808 follows kick with glides
    bass808(t0, root, beat * 1.6, 0.55 * intensity);
    bass808(t0 + beat * 2, root * (bar % 2 === 0 ? 1 : 1.5), beat * 1.4, 0.48 * intensity);
    if (bar % 2 === 1) bass808(t0 + beat * 3.25, root * 1.189, beat * 0.7, 0.38 * intensity);

    // hats
    for (let s = 0; s < 16; s++) {
      const swing = s % 2 === 1 ? 0.012 : 0;
      const at = t0 + (s * beat) / 4 + swing;
      if (bar < 2 && s % 2 === 1) continue;
      hat(at, s % 4 === 0 ? 0.15 : s % 2 === 0 ? 0.09 : 0.055, s === 14);
    }
    if (bar % 4 === 3) {
      for (let s = 0; s < 8; s++) {
        hat(t0 + beat * 3 + (s * beat) / 8, 0.07 + s * 0.012, false);
      }
    }
  }

  const buffer = await ctx.startRendering();

  // gentle fade in/out
  const fadeIn = Math.floor(0.02 * sampleRate);
  const fadeOut = Math.floor(0.6 * sampleRate);
  const len = buffer.length;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < fadeIn; i++) data[i] *= i / fadeIn;
    for (let i = 0; i < fadeOut; i++) data[len - 1 - i] *= i / fadeOut;
  }
  return buffer;
}

export { TAU };
