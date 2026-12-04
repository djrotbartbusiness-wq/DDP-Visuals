import type { AudioFrameData, DetectionSettings } from '../types';
import { syntheticFrame } from './synth';
import { defaultDetectionSettings } from '../layers';

const BANDS = 64;
const MIN_DB = -88;
const MAX_DB = -16;

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

export interface LoadedAudio {
  name: string;
  duration: number;
  sampleRate: number;
  channels: number;
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private buffer: AudioBuffer | null = null;
  private freq = new Uint8Array(0);
  private timeData = new Float32Array(0);
  private binRanges: Array<[number, number]> = [];
  private spectrum = new Float32Array(BANDS);
  private smoothed = new Float32Array(BANDS);
  private kick = 0;
  private bass = 0;
  private snare = 0;
  private low = 0;
  private mid = 0;
  private high = 0;
  private treble = 0;
  private volume = 0;
  private beat = 0;
  private kickEnv = 0;
  private snareEnv = 0;
  private kickHistory: number[] = [];
  private kickBaseline = 0;
  private prevKickRaw = 0;
  private kickPeak = 0;
  private kickFrames = 0;
  private bassHistory: number[] = [];
  private snareHistory: number[] = [];
  private prevSpectrum = new Float32Array(BANDS);
  private det: DetectionSettings = defaultDetectionSettings();
  private lastKickAt = -99;
  private lastSnareAt = -99;
  private lastBeatAt = -1;
  private lastFrame: AudioFrameData | null = null;
  private offset = 0;
  private startAt = 0;
  private playing = false;
  private volumeSetting = 0.9;
  private lastSampleAt = 0;
  private currentTime = 0;
  private endedGuard = false;
  onEnded: (() => void) | null = null;
  onState: (() => void) | null = null;

  setDetection(det: DetectionSettings) { this.det = det; }

  async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.gain = this.ctx.createGain();
      this.gain.gain.value = this.volumeSetting;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 4096;
      this.analyser.smoothingTimeConstant = 0.72;
      this.analyser.minDecibels = MIN_DB;
      this.analyser.maxDecibels = MAX_DB;
      this.analyser.connect(this.gain);
      this.gain.connect(this.ctx.destination);
      this.freq = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeData = new Float32Array(4096);
      const nyquist = this.ctx.sampleRate / 2;
      const lo = 30;
      const hi = 16000;
      const bins = this.analyser.frequencyBinCount;
      this.binRanges = [];
      for (let b = 0; b < BANDS; b++) {
        const f0 = lo * Math.pow(hi / lo, b / BANDS);
        const f1 = lo * Math.pow(hi / lo, (b + 1) / BANDS);
        const i0 = Math.max(0, Math.floor((f0 / nyquist) * bins));
        const i1 = Math.max(i0 + 1, Math.ceil((f1 / nyquist) * bins));
        this.binRanges.push([Math.min(i0, bins - 1), Math.min(i1, bins)]);
      }
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    return this.ctx;
  }

  get hasAudio(): boolean {
    return !!this.buffer;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get duration(): number {
    return this.buffer?.duration ?? 0;
  }

  getAudioBuffer(): AudioBuffer | null {
    return this.buffer;
  }

  async loadFile(file: File): Promise<LoadedAudio> {
    const ctx = await this.ensureContext();
    const bytes = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(bytes);
    this.setBuffer(decoded);
    return {
      name: file.name.replace(/\.[^.]+$/, ''),
      duration: decoded.duration,
      sampleRate: decoded.sampleRate,
      channels: decoded.numberOfChannels,
    };
  }

  setBuffer(buffer: AudioBuffer, name = 'Demo Beat') {
    this.stopSource();
    this.buffer = buffer;
    this.offset = 0;
    this.playing = false;
    this.resetFrame();
    this.lastFrame = null;
    this.onState?.();
    return name;
  }

  setVolume(value: number) {
    this.volumeSetting = clamp(value, 0, 1.5);
    if (this.gain && this.ctx) {
      this.gain.gain.setTargetAtTime(this.volumeSetting, this.ctx.currentTime, 0.02);
    }
  }

  getVolume() {
    return this.volumeSetting;
  }

  getTime(): number {
    if (this.playing && this.ctx) {
      const t = this.offset + (this.ctx.currentTime - this.startAt);
      return Math.max(0, Math.min(this.buffer?.duration ?? 0, t));
    }
    return this.offset;
  }

  async play(from?: number) {
    if (!this.buffer) return;
    const ctx = await this.ensureContext();
    const offset = Math.max(0, Math.min(this.buffer.duration - 0.01, from ?? this.offset));
    this.stopSource();
    this.endedGuard = false;
    const source = ctx.createBufferSource();
    source.buffer = this.buffer;
    source.connect(this.analyser!);
    this.startAt = ctx.currentTime + 0.03;
    source.start(this.startAt, offset);
    this.source = source;
    this.offset = offset;
    this.playing = true;
    this.lastSampleAt = performance.now();
    source.onended = () => {
      if (this.endedGuard) return;
      if (this.playing && this.getTime() >= (this.buffer?.duration ?? 0) - 0.08) {
        this.playing = false;
        this.offset = this.buffer?.duration ?? 0;
        this.resetFrame();
        this.onEnded?.();
        this.onState?.();
      }
    };
    this.onState?.();
  }

  pause() {
    if (!this.playing) return;
    this.offset = this.getTime();
    this.stopSource();
    this.playing = false;
    this.onState?.();
  }

  async toggle(from?: number) {
    if (this.playing) this.pause();
    else await this.play(from);
  }

  async seek(time: number) {
    const t = Math.max(0, Math.min(this.duration, time));
    if (this.playing) {
      await this.play(t);
    } else {
      this.offset = t;
      this.resetFrame();
      this.lastFrame = null;
      this.onState?.();
    }
  }

  private stopSource() {
    if (this.source) {
      this.endedGuard = true;
      try {
        this.source.stop();
      } catch {
        /* already stopped */
      }
      this.source.disconnect();
      this.source = null;
    }
  }

  private resetFrame() {
    this.spectrum.fill(0);
    this.smoothed.fill(0);
    this.prevSpectrum.fill(0);
    this.kick = 0; this.bass = 0; this.snare = 0; this.low = 0; this.mid = 0; this.high = 0; this.treble = 0; this.volume = 0; this.beat = 0;
    this.kickEnv = 0; this.snareEnv = 0;
    this.kickHistory = []; this.bassHistory = []; this.snareHistory = [];
    this.kickBaseline = 0; this.prevKickRaw = 0; this.kickPeak = 0; this.kickFrames = 0;
  }

  /** Read realtime analysis; falls back to musical idle motion when no track is loaded. */
  sample(time: number): AudioFrameData {
    if (!this.buffer) return syntheticFrame(time);
    if (!this.playing || !this.analyser) {
      return (
        this.lastFrame ?? {
          time, spectrum: new Float32Array(BANDS),
          kick: 0, bass: 0, snare: 0, low: 0, mid: 0, high: 0, treble: 0, volume: 0, beat: 0,
        }
      );
    }

    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.004, (now - this.lastSampleAt) / 1000));
    this.lastSampleAt = now;

    this.analyser.getByteFrequencyData(this.freq);
    this.analyser.getFloatTimeDomainData(this.timeData);

    let sum = 0;
    for (let i = 0; i < this.timeData.length; i++) sum += this.timeData[i] * this.timeData[i];
    const rms = Math.sqrt(sum / this.timeData.length);
    const volTarget = clamp((rms - 0.004) * 8);

    let subSum = 0, bassSum = 0, lowSum = 0, midSum = 0, highSum = 0, snBody = 0, snSnap = 0;
    let subN = 0, bassN = 0, lowN = 0, midN = 0, highN = 0, snBodyN = 0, snSnapN = 0;
    let fluxSum = 0;
    for (let b = 0; b < BANDS; b++) {
      const [i0, i1] = this.binRanges[b];
      let peak = 0;
      for (let i = i0; i < i1; i++) peak = Math.max(peak, this.freq[i]);
      const value = Math.pow(peak / 255, 1.18);
      const prev = this.smoothed[b];
      this.smoothed[b] = prev + (value - prev) * (value > prev ? 0.72 : 0.18);
      const v = this.spectrum[b] = this.smoothed[b];
      fluxSum += Math.max(0, v - this.prevSpectrum[b]);
      this.prevSpectrum[b] = v;
      if (b < 4) { subSum += v; subN++; }
      if (b >= 3 && b < 10) { bassSum += v; bassN++; }
      if (b < 10) { lowSum += v; lowN++; }
      if (b >= 10 && b < 28) { midSum += v; midN++; snBody += v; snBodyN++; }
      if (b >= 28) { highSum += v; highN++; snSnap += v; snSnapN++; }
    }
    const subE = subSum / Math.max(1, subN);
    const bassE = bassSum / Math.max(1, bassN);
    const lowE = lowSum / Math.max(1, lowN);
    const midE = midSum / Math.max(1, midN);
    const highE = highSum / Math.max(1, highN);
    const snBodyE = snBody / Math.max(1, snBodyN);
    const snSnapE = snSnap / Math.max(1, snSnapN);
    const flux = fluxSum / BANDS;

    const det = this.det;
    const sens = (c: any) => 0.25 + (clamp((c?.sensitivity ?? 60) / 100, 0, 1)) * 1.75;
    const gate = (v: number, c: any) => v < (c?.noiseGate ?? 0.02) ? 0 : v;
    const atkRel = (cur: number, target: number, c: any) => {
      const a = 0.08 + clamp(c?.attack ?? 0.7, 0, 1) * 0.9;
      const r = 0.04 + clamp(c?.release ?? 0.25, 0, 1) * 0.6;
      return cur + (target - cur) * (target > cur ? a : r);
    };
    const smooth = (c: any) => clamp(c?.smoothing ?? 0.2, 0, 0.95);

    const lowTarget = clamp(gate(lowE * 1.45 * sens(det.low), det.low));
    const bassTarget = clamp(gate(bassE * 1.55 * sens(det.bass), det.bass));
    const midTarget = clamp(gate(midE * 1.85 * sens(det.mid), det.mid));
    const highTarget = clamp(gate(highE * 2.1 * sens(det.high), det.high));
    this.low = clamp(atkRel(this.low, lowTarget, det.low) * (1 - smooth(det.low) * 0.2) + this.low * smooth(det.low) * 0.2);
    this.bass = clamp(atkRel(this.bass, bassTarget, det.bass) * (1 - smooth(det.bass) * 0.2) + this.bass * smooth(det.bass) * 0.2);
    this.mid = clamp(atkRel(this.mid, midTarget, det.mid) * (1 - smooth(det.mid) * 0.2) + this.mid * smooth(det.mid) * 0.2);
    this.high = clamp(atkRel(this.high, highTarget, det.high) * (1 - smooth(det.high) * 0.2) + this.high * smooth(det.high) * 0.2);
    this.treble = this.high;
    this.volume += (volTarget - this.volume) * (volTarget > this.volume ? 0.6 : 0.12);

    // Kick: only hard sub transients. The slow baseline tracks the sustained
    // low-end level so held bass notes never register, and the adaptive peak
    // gate only lets the hardest hits of the current section through.
    const kickRaw = clamp(gate(subE * 2.5 * sens(det.kick), det.kick));
    if (this.kickFrames++ === 0) {
      this.kickBaseline = kickRaw;
      this.prevKickRaw = kickRaw;
      this.kickPeak = 0;
    }
    const kickFlux = Math.max(0, kickRaw - this.prevKickRaw);
    this.prevKickRaw = kickRaw;
    this.kickHistory.push(kickRaw);
    if (this.kickHistory.length > 48) this.kickHistory.shift();
    this.kickBaseline +=
      (kickRaw - this.kickBaseline) * (kickRaw > this.kickBaseline ? 0.05 : 0.11);
    const kickTransient = Math.max(0, kickRaw - this.kickBaseline);
    this.kickPeak = Math.max(kickTransient, this.kickPeak * Math.exp(-dt / 1.3));
    const kickSens = clamp((det.kick.sensitivity ?? 60) / 100);
    const hardestFraction = clamp(0.74 - kickSens * 0.6, 0.12, 0.74);
    const hardEnough = this.kickPeak < 0.02 || kickTransient >= this.kickPeak * hardestFraction;

    const snareRaw = clamp(gate((snBodyE * 0.9 + snSnapE * 1.6) * 1.1 * sens(det.snare), det.snare));
    const bassHistAvg = this.bassHistory.length ? this.bassHistory.reduce((a,b)=>a+b,0)/this.bassHistory.length : 0;
    const sustainedBass =
      bassE > bassHistAvg * 1.05 && kickFlux < Math.max(0.02, this.kickPeak * 0.18);
    const kickCooldown = Math.max(0.16, (det.kick.cooldownMs ?? 120) / 1000);
    const elapsed = this.ctx ? this.ctx.currentTime : 0;
    const kickFloor = Math.max(
      0.14 + (1 - kickSens) * 0.34,
      det.kick.threshold ?? 0.08,
    );
    let kickTargetEnv = this.kickEnv * Math.exp(-dt * (4 + (1 - clamp(det.kick.release ?? 0.25,0,1)) * 12));
    const kickCandidate =
      !sustainedBass &&
      kickFlux > 0.012 &&
      kickRaw > kickFloor &&
      kickTransient > Math.max(0.06, (det.kick.minTrigger ?? 0.05) * 1.6) &&
      hardEnough &&
      elapsed - this.lastKickAt > kickCooldown;
    if (kickCandidate) {
      // A kick must stay sub-dominant; otherwise this is a snare/clap.
      if (kickRaw * 0.9 + kickTransient * 2.0 > snareRaw * 0.85) {
        kickTargetEnv = Math.max(kickTargetEnv, clamp(kickRaw * 0.5 + kickTransient * 3.0 + flux * 1.6));
        this.lastKickAt = elapsed;
      }
    }
    this.kickEnv = kickTargetEnv;
    this.kick = clamp(this.kickEnv);

    // Bass history for sustained-bass rejection
    this.bassHistory.push(bassE);
    if (this.bassHistory.length > 40) this.bassHistory.shift();

    // Snare: body+snap transient, reject pure kick
    this.snareHistory.push(snareRaw);
    if (this.snareHistory.length > 36) this.snareHistory.shift();
    const snareAvg = this.snareHistory.reduce((a, b) => a + b, 0) / this.snareHistory.length;
    const snareTransient = Math.max(0, snareRaw - snareAvg * 1.1 - (det.snare.threshold ?? 0.1) * 0.3);
    const snareCooldown = (det.snare.cooldownMs ?? 110) / 1000;
    let snareTargetEnv = this.snareEnv * Math.exp(-dt * (4 + (1 - clamp(det.snare.release ?? 0.25,0,1)) * 10));
    if (snareTransient > (det.snare.minTrigger ?? 0.05) && snareRaw > (det.snare.threshold ?? 0.1) && elapsed - this.lastSnareAt > snareCooldown) {
      const snareScore = snareTransient * 2.4 + snareRaw * 0.6 + highE * 0.4;
      const kickScore = kickRaw * 0.7 + kickTransient * 2.0;
      if (snareScore > kickScore * 0.75 && highE > 0.04) {
        snareTargetEnv = Math.max(snareTargetEnv, clamp(snareScore));
        this.lastSnareAt = elapsed;
      }
    }
    this.snareEnv = snareTargetEnv;
    this.snare = clamp(this.snareEnv);

    // Beat
    const beatAvg = this.bassHistory.length ? this.bassHistory.reduce((a,b)=>a+b,0)/this.bassHistory.length : 0;
    if (this.bass > beatAvg * 1.15 + 0.05 && this.bass > 0.14 && elapsed - this.lastBeatAt > 0.19) {
      this.lastBeatAt = elapsed;
      this.beat = 1;
    } else {
      this.beat *= Math.exp(-dt * 5.2);
    }

    const frame: AudioFrameData = {
      time,
      spectrum: this.spectrum.slice(),
      kick: clamp(this.kick),
      bass: clamp(this.bass),
      snare: clamp(this.snare),
      low: clamp(this.low),
      mid: clamp(this.mid),
      high: clamp(this.high),
      treble: clamp(this.treble),
      volume: clamp(this.volume),
      beat: clamp(this.beat),
    };
    this.lastFrame = frame;
    return frame;
  }

  dispose() {
    this.stopSource();
    try {
      this.analyser?.disconnect();
      this.gain?.disconnect();
      this.ctx?.close();
    } catch {
      /* noop */
    }
    this.ctx = null;
    this.analyser = null;
    this.gain = null;
    this.buffer = null;
  }
}
