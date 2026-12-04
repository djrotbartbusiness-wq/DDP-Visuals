/// <reference lib="webworker" />

const BANDS = 64;
const FFT_SIZE = 2048;
const MIN_DB = -86;
const MAX_DB = -12;

type AnalyzeMessage = {
  channels: Float32Array[];
  sampleRate: number;
  start: number;
  end: number;
  fps: number;
};

function fftInPlace(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let tr = re[i]; re[i] = re[j]; re[j] = tr;
      let ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenR = Math.cos(ang);
    const wlenI = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wr = 1, wi = 0;
      for (let j = 0; j < half; j++) {
        const ur = re[i + j], ui = im[i + j];
        const vr = re[i + j + half] * wr - im[i + j + half] * wi;
        const vi = re[i + j + half] * wi + im[i + j + half] * wr;
        re[i + j] = ur + vr; im[i + j] = ui + vi;
        re[i + j + half] = ur - vr; im[i + j + half] = ui - vi;
        const nwr = wr * wlenR - wi * wlenI;
        wi = wr * wlenI + wi * wlenR;
        wr = nwr;
      }
    }
  }
}

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const avg = (arr: Float32Array, from: number, to: number) => {
  let s = 0; const a = Math.max(0, from), b = Math.min(arr.length, to);
  for (let i = a; i < b; i++) s += arr[i];
  return s / Math.max(1, b - a);
};

self.onmessage = (event: MessageEvent<AnalyzeMessage>) => {
  const { channels, sampleRate, start, end, fps } = event.data;
  const frames = Math.max(1, Math.ceil((end - start) * fps));
  const mono = new Float32Array(Math.floor((end - start) * sampleRate) + FFT_SIZE * 2);
  const baseSample = Math.floor(start * sampleRate);
  const sourceLength = channels[0]?.length ?? 0;
  const invCh = 1 / Math.max(1, channels.length);

  for (let i = 0; i < mono.length; i++) {
    const src = baseSample + i - FFT_SIZE / 2;
    if (src < 0 || src >= sourceLength) continue;
    let sum = 0;
    for (let c = 0; c < channels.length; c++) sum += channels[c][src] ?? 0;
    mono[i] = sum * invCh;
  }

  const nyquist = sampleRate / 2;
  const binCount = FFT_SIZE / 2;
  const ranges: Array<[number, number]> = [];
  const lo = 30, hi = 16000;
  for (let b = 0; b < BANDS; b++) {
    const f0 = lo * Math.pow(hi / lo, b / BANDS);
    const f1 = lo * Math.pow(hi / lo, (b + 1) / BANDS);
    const i0 = Math.max(0, Math.floor((f0 / nyquist) * binCount));
    const i1 = Math.max(i0 + 1, Math.ceil((f1 / nyquist) * binCount));
    ranges.push([Math.min(i0, binCount - 1), Math.min(i1, binCount)]);
  }

  const win = new Float32Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1));
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);

  const spectrum = new Float32Array(frames * BANDS);
  const kick = new Float32Array(frames);
  const bass = new Float32Array(frames);
  const snare = new Float32Array(frames);
  const low = new Float32Array(frames);
  const mid = new Float32Array(frames);
  const high = new Float32Array(frames);
  const treble = new Float32Array(frames);
  const volume = new Float32Array(frames);
  const beat = new Float32Array(frames);

  const smoothed = new Float32Array(BANDS);
  const prevSpec = new Float32Array(BANDS);
  const subRaw = new Float32Array(frames);
  const bassRaw = new Float32Array(frames);
  const snareRaw = new Float32Array(frames);
  const flux = new Float32Array(frames);

  for (let f = 0; f < frames; f++) {
    const offset = Math.round((f / fps) * sampleRate);
    for (let i = 0; i < FFT_SIZE; i++) { re[i] = (mono[offset + i] ?? 0) * win[i]; im[i] = 0; }
    fftInPlace(re, im);

    let subSum = 0, bassSum = 0, lowSum = 0, midSum = 0, highSum = 0, snareBody = 0, snareSnap = 0, fluxSum = 0;
    let subN = 0, bassN = 0, lowN = 0, midN = 0, highN = 0, snareBodyN = 0, snareSnapN = 0;
    for (let b = 0; b < BANDS; b++) {
      const [i0, i1] = ranges[b];
      let peak = 0;
      for (let i = i0; i < i1; i++) { const mag = Math.hypot(re[i], im[i]); if (mag > peak) peak = mag; }
      const amp = (peak * 2) / FFT_SIZE;
      const db = 20 * Math.log10(amp + 1e-9);
      const raw = clamp((db - MIN_DB) / (MAX_DB - MIN_DB));
      const shaped = Math.pow(raw, 1.15);
      const prev = smoothed[b];
      smoothed[b] = prev + (shaped - prev) * (shaped > prev ? 0.72 : 0.2);
      const v = smoothed[b];
      spectrum[f * BANDS + b] = v;
      const d = Math.max(0, v - prevSpec[b]);
      fluxSum += d;
      prevSpec[b] = v;

      if (b < 4) { subSum += v; subN++; }
      if (b >= 3 && b < 10) { bassSum += v; bassN++; }
      if (b < 10) { lowSum += v; lowN++; }
      if (b >= 10 && b < 28) { midSum += v; midN++; snareBody += v; snareBodyN++; }
      if (b >= 28 && b < 50) { highSum += v; highN++; snareSnap += v; snareSnapN++; }
      if (b >= 50) { highSum += v; highN++; snareSnap += v; snareSnapN++; }
    }

    const subE = subSum / Math.max(1, subN);
    const bassE = bassSum / Math.max(1, bassN);
    const lowE = lowSum / Math.max(1, lowN);
    const midE = midSum / Math.max(1, midN);
    const highE = highSum / Math.max(1, highN);
    const snBodyE = snareBody / Math.max(1, snareBodyN);
    const snSnapE = snareSnap / Math.max(1, snareSnapN);

    low[f] = clamp(lowE * 1.45);
    bass[f] = clamp(bassE * 1.55);
    mid[f] = clamp(midE * 1.85);
    high[f] = clamp(highE * 2.1);
    treble[f] = high[f];
    subRaw[f] = clamp(subE * 2.5);
    bassRaw[f] = clamp(bassE * 1.9);
    // Snare: needs presence/snap + transient, but penalize if it's purely sub-heavy kick
    snareRaw[f] = clamp((snBodyE * 0.9 + snSnapE * 1.6) * 1.1);
    flux[f] = fluxSum / BANDS;

    let rms = 0;
    for (let i = 0; i < 1024; i++) { const s = mono[offset + i * 2] ?? 0; rms += s * s; }
    volume[f] = clamp((Math.sqrt(rms / 1024) - 0.004) * 8);

    if (f % 96 === 0) (self as unknown as Worker).postMessage({ type: 'progress', value: f / frames });
  }

  // Kick detection: only hard sub transients, reject sustained bass
  let kickEnv = 0, lastKick = -99;
  let kickBaseline = 0, prevKick = 0, kickPeak = 0;
  const kickDt = 1 / fps;
  const hardestFraction = 0.47;
  const kickFloor = 0.316;
  for (let f = 0; f < frames; f++) {
    const kickRaw = subRaw[f];
    if (f === 0) { kickBaseline = kickRaw; prevKick = kickRaw; }
    const kickFlux = Math.max(0, kickRaw - prevKick);
    prevKick = kickRaw;
    kickBaseline += (kickRaw - kickBaseline) * (kickRaw > kickBaseline ? 0.05 : 0.11);
    const transient = Math.max(0, kickRaw - kickBaseline);
    kickPeak = Math.max(transient, kickPeak * Math.exp(-kickDt / 1.3));
    const hardEnough = kickPeak < 0.02 || transient >= kickPeak * hardestFraction;
    const bassAvg = avg(bassRaw, f - 48, f);
    const sustainedBass = bassRaw[f] > bassAvg * 1.05 && kickFlux < Math.max(0.02, kickPeak * 0.18);
    const fluxT = Math.max(0, flux[f] - avg(flux, f - 30, f) * 1.1);
    const cooldown = Math.max(6, Math.round(fps * 0.16));
    let target = 0;
    if (!sustainedBass && kickFlux > 0.012 && kickRaw > 0.316 && transient > 0.06 && hardEnough && f - lastKick >= cooldown) {
      // A kick must stay sub-dominant, otherwise this is a snare/clap.
      const snap = snareRaw[f];
      if (kickRaw * 0.9 + transient * 2.0 > snap * 0.85) {
        target = clamp(kickRaw * 0.5 + transient * 3.0 + fluxT * 1.6);
        lastKick = f;
      }
    }
    kickEnv = target > kickEnv ? kickEnv + (target - kickEnv) * 0.92 : kickEnv * Math.exp(-9 / fps);
    kick[f] = clamp(kickEnv);
  }

  // Snare detection: transient with body+snap, reject pure kick
  let snareEnv = 0, lastSnare = -99;
  for (let f = 0; f < frames; f++) {
    const localAvg = avg(snareRaw, f - 36, f);
    const transient = Math.max(0, snareRaw[f] - localAvg * 1.1 - 0.03);
    const snapBand = avg(high, Math.max(0, f - 1), f + 1);
    const subBand = subRaw[f];
    const cooldown = Math.max(3, Math.round(fps * 0.11));
    let target = 0;
    if (transient > 0.035 && snareRaw[f] > 0.12 && f - lastSnare >= cooldown) {
      // Snare should have snap/high-mid presence; if it's just sub, it's not snare
      const snareScore = transient * 2.4 + snareRaw[f] * 0.6 + snapBand * 0.4;
      const kickScore = subBand * 0.7 + Math.max(0, subRaw[f] - avg(subRaw, f - 30, f)) * 2.0;
      if (snareScore > kickScore * 0.75 && snapBand > 0.05) {
        target = clamp(snareScore);
        lastSnare = f;
      }
    }
    snareEnv = target > snareEnv ? snareEnv + (target - snareEnv) * 0.9 : snareEnv * Math.exp(-8 / fps);
    snare[f] = clamp(snareEnv);
  }

  // Beat detection from bass
  let lastBeat = -10;
  for (let f = 0; f < frames; f++) {
    const localAvg = avg(bass, f - 32, f);
    const cooldown = Math.max(4, Math.round(fps * 0.19));
    if (bass[f] > localAvg * 1.22 + 0.055 && bass[f] > 0.14 && f - lastBeat > cooldown) {
      lastBeat = f; beat[f] = 1;
    } else {
      beat[f] = (beat[f - 1] ?? 0) * Math.exp(-5.2 / fps);
    }
  }

  const payload = {
    type: 'done' as const,
    frames, spectrum, kick, bass, snare, low, mid, high, treble, volume, beat,
  };
  (self as unknown as Worker).postMessage(payload, [
    spectrum.buffer, kick.buffer, bass.buffer, snare.buffer, low.buffer, mid.buffer, high.buffer, treble.buffer, volume.buffer, beat.buffer,
  ]);
};

export {};
