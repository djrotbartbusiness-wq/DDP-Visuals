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
      let tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      let ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenR = Math.cos(ang);
    const wlenI = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wr = 1;
      let wi = 0;
      for (let j = 0; j < half; j++) {
        const ur = re[i + j];
        const ui = im[i + j];
        const vr = re[i + j + half] * wr - im[i + j + half] * wi;
        const vi = re[i + j + half] * wi + im[i + j + half] * wr;
        re[i + j] = ur + vr;
        im[i + j] = ui + vi;
        re[i + j + half] = ur - vr;
        im[i + j + half] = ui - vi;
        const nwr = wr * wlenR - wi * wlenI;
        wi = wr * wlenI + wi * wlenR;
        wr = nwr;
      }
    }
  }
}

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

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
  const lo = 30;
  const hi = 16000;
  for (let b = 0; b < BANDS; b++) {
    const f0 = lo * Math.pow(hi / lo, b / BANDS);
    const f1 = lo * Math.pow(hi / lo, (b + 1) / BANDS);
    const i0 = Math.max(0, Math.floor((f0 / nyquist) * binCount));
    const i1 = Math.max(i0 + 1, Math.ceil((f1 / nyquist) * binCount));
    ranges.push([Math.min(i0, binCount - 1), Math.min(i1, binCount)]);
  }

  const window = new Float32Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1));
  }
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const spectrum = new Float32Array(frames * BANDS);
  const bass = new Float32Array(frames);
  const kick = new Float32Array(frames);
  const kickRawArr = new Float32Array(frames);
  const mid = new Float32Array(frames);
  const treble = new Float32Array(frames);
  const volume = new Float32Array(frames);
  const beat = new Float32Array(frames);
  const smoothed = new Float32Array(BANDS);

  for (let f = 0; f < frames; f++) {
    const offset = Math.round((f / fps) * sampleRate);
    for (let i = 0; i < FFT_SIZE; i++) {
      re[i] = (mono[offset + i] ?? 0) * window[i];
      im[i] = 0;
    }
    fftInPlace(re, im);

    let bassSum = 0;
    let midSum = 0;
    let trebleSum = 0;
    let bassN = 0;
    let midN = 0;
    let trebleN = 0;

    for (let b = 0; b < BANDS; b++) {
      const [i0, i1] = ranges[b];
      let peak = 0;
      for (let i = i0; i < i1; i++) {
        const mag = Math.hypot(re[i], im[i]);
        if (mag > peak) peak = mag;
      }
      const amp = (peak * 2) / FFT_SIZE;
      const db = 20 * Math.log10(amp + 1e-9);
      const raw = clamp((db - MIN_DB) / (MAX_DB - MIN_DB));
      const shaped = Math.pow(raw, 1.15);
      const prev = smoothed[b];
      smoothed[b] = prev + (shaped - prev) * (shaped > prev ? 0.72 : 0.2);
      const v = smoothed[b];
      spectrum[f * BANDS + b] = v;
      if (b < 9) {
        bassSum += v;
        bassN++;
      } else if (b < 28) {
        midSum += v;
        midN++;
      } else if (b < 50) {
        trebleSum += v;
        trebleN++;
      }
    }

    bass[f] = clamp((bassSum / Math.max(1, bassN)) * 1.5);
    mid[f] = clamp((midSum / Math.max(1, midN)) * 1.8);
    treble[f] = clamp((trebleSum / Math.max(1, trebleN)) * 2.1);

    let kickSum = 0;
    for (let b = 0; b < 5; b++) kickSum += spectrum[f * BANDS + b];
    kickRawArr[f] = clamp((kickSum / 5) * 2.4);

    let rms = 0;
    for (let i = 0; i < 1024; i++) {
      const s = mono[offset + i * 2] ?? 0;
      rms += s * s;
    }
    rms = Math.sqrt(rms / 1024);
    volume[f] = clamp((rms - 0.004) * 8);

    if (f % 96 === 0) {
      (self as unknown as Worker).postMessage({ type: 'progress', value: f / frames });
    }
  }

  // Kick envelope: transient-sensitive low-end pump
  let kickEnv = 0;
  for (let f = 0; f < frames; f++) {
    const from = Math.max(0, f - 40);
    let avg = 0;
    for (let k = from; k < f; k++) avg += kickRawArr[k];
    avg /= Math.max(1, f - from);
    const kickTransient = Math.max(0, kickRawArr[f] - avg * 1.05 - 0.02);
    const kickTarget = clamp(kickRawArr[f] * 0.75 + kickTransient * 2.8);
    const up = 0.95;
    const down = Math.exp(-10 / fps); // punchy decay
    kickEnv = kickTarget > kickEnv ? kickEnv + (kickTarget - kickEnv) * up : kickEnv * down;
    kick[f] = clamp(kickEnv);
  }

  // beat detection over the whole analysis, using a rolling bass average
  let lastBeat = -10;
  for (let f = 0; f < frames; f++) {
    const from = Math.max(0, f - 32);
    let avg = 0;
    for (let k = from; k < f; k++) avg += bass[k];
    avg /= Math.max(1, f - from);
    const cooldown = Math.max(4, Math.round(fps * 0.19));
    if (bass[f] > avg * 1.22 + 0.055 && bass[f] > 0.14 && f - lastBeat > cooldown) {
      lastBeat = f;
      beat[f] = 1;
    } else {
      beat[f] = (beat[f - 1] ?? 0) * Math.exp(-5.2 / fps);
    }
  }

  const payload = {
    type: 'done' as const,
    frames,
    spectrum,
    bass,
    kick,
    mid,
    treble,
    volume,
    beat,
  };
  (self as unknown as Worker).postMessage(payload, [
    spectrum.buffer,
    bass.buffer,
    kick.buffer,
    mid.buffer,
    treble.buffer,
    volume.buffer,
    beat.buffer,
  ]);
};

export {};
