import type { AudioFrameData } from '../types';
import { syntheticFrame } from './synth';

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
  private bass = 0;
  private kick = 0;
  private kickEnv = 0;
  private mid = 0;
  private treble = 0;
  private volume = 0;
  private beat = 0;
  private beatHistory: number[] = [];
  private kickHistory: number[] = [];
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
    this.bass = 0;
    this.mid = 0;
    this.treble = 0;
    this.volume = 0;
    this.beat = 0;
    this.kick = 0;
    this.kickEnv = 0;
    this.beatHistory = [];
    this.kickHistory = [];
  }

  /** Read realtime analysis; falls back to musical idle motion when no track is loaded. */
  sample(time: number): AudioFrameData {
    if (!this.buffer) return syntheticFrame(time);
    if (!this.playing || !this.analyser) {
      return (
        this.lastFrame ?? {
          time,
          spectrum: new Float32Array(BANDS),
          bass: 0,
          kick: 0,
          mid: 0,
          treble: 0,
          volume: 0,
          beat: 0,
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

    let bassSum = 0;
    let midSum = 0;
    let trebleSum = 0;
    let bassN = 0;
    let midN = 0;
    let trebleN = 0;

    for (let b = 0; b < BANDS; b++) {
      const [i0, i1] = this.binRanges[b];
      let peak = 0;
      for (let i = i0; i < i1; i++) peak = Math.max(peak, this.freq[i]);
      const value = Math.pow(peak / 255, 1.18);
      const prev = this.smoothed[b];
      const target = value;
      const attack = 0.72;
      const release = 0.18;
      this.smoothed[b] = prev + (target - prev) * (target > prev ? attack : release);
      this.spectrum[b] = this.smoothed[b];
      if (b < 9) {
        bassSum += this.spectrum[b];
        bassN++;
      } else if (b < 28) {
        midSum += this.spectrum[b];
        midN++;
      } else if (b < 50) {
        trebleSum += this.spectrum[b];
        trebleN++;
      }
    }

    const bassTarget = clamp((bassSum / Math.max(1, bassN)) * 1.6);
    const midTarget = clamp((midSum / Math.max(1, midN)) * 1.9);
    const trebleTarget = clamp((trebleSum / Math.max(1, trebleN)) * 2.1);
    this.bass += (bassTarget - this.bass) * (bassTarget > this.bass ? 0.85 : 0.22);
    this.mid += (midTarget - this.mid) * (midTarget > this.mid ? 0.7 : 0.18);
    this.treble += (trebleTarget - this.treble) * (trebleTarget > this.treble ? 0.6 : 0.15);
    this.volume += (volTarget - this.volume) * (volTarget > this.volume ? 0.6 : 0.12);

    // Kick: focus on very low bands (sub/kick) for punchy pump reactions
    let kickSum = 0;
    let kickN = 0;
    for (let b = 0; b < 5; b++) { kickSum += this.spectrum[b]; kickN++; }
    const kickRaw = clamp((kickSum / Math.max(1, kickN)) * 2.4);
    this.kickHistory.push(kickRaw);
    if (this.kickHistory.length > 40) this.kickHistory.shift();
    const kickAvg = this.kickHistory.reduce((a, b) => a + b, 0) / this.kickHistory.length;
    const kickTransient = Math.max(0, kickRaw - kickAvg * 1.05 - 0.02);
    const kickTarget = clamp(kickRaw * 0.75 + kickTransient * 2.8);
    this.kickEnv += (kickTarget - this.kickEnv) * (kickTarget > this.kickEnv ? 0.95 : 0.28);
    this.kick = clamp(this.kickEnv);

    this.beatHistory.push(this.bass);
    if (this.beatHistory.length > 36) this.beatHistory.shift();
    const avg = this.beatHistory.reduce((a, b) => a + b, 0) / this.beatHistory.length;
    const elapsed = this.ctx ? this.ctx.currentTime : 0;
    if (this.bass > avg * 1.22 + 0.055 && this.bass > 0.14 && elapsed - this.lastBeatAt > 0.19) {
      this.lastBeatAt = elapsed;
      this.beat = 1;
    } else {
      this.beat *= Math.exp(-dt * 5.2);
    }

    const frame: AudioFrameData = {
      time,
      spectrum: this.spectrum.slice(),
      bass: clamp(this.bass),
      kick: clamp(this.kick),
      mid: clamp(this.mid),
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
