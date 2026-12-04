import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from 'webm-muxer';
import { VisualRenderer } from './Renderer';
import { analyzeAudio } from '../audio/analysis';
import { syntheticFrame } from '../audio/synth';
import type { AudioFrameData, ExportSettings, Project } from '../types';

export type ExportPhase =
  | 'preparing'
  | 'analyzing'
  | 'audio'
  | 'rendering'
  | 'finalizing'
  | 'done'
  | 'error'
  | 'cancelled';

export interface ExportProgress {
  phase: ExportPhase;
  progress: number;
  frame: number;
  totalFrames: number;
  fps: number;
  etaSeconds: number;
  message: string;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  size: number;
  format: 'mp4' | 'webm';
  width: number;
  height: number;
  duration: number;
  elapsed: number;
  realtime: boolean;
}

export interface ExportOptions {
  project: Project;
  settings: ExportSettings;
  audioBuffer: AudioBuffer | null;
  onProgress?: (progress: ExportProgress) => void;
  shouldCancel?: () => boolean;
}

interface CodecChoice {
  container: 'mp4' | 'webm';
  videoConfig: VideoEncoderConfig;
  muxerVideoCodec: 'avc' | 'V_VP9' | 'V_VP8';
  audioConfig: AudioEncoderConfig | null;
  muxerAudioCodec: 'aac' | 'A_OPUS';
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function even(n: number) {
  return Math.max(2, Math.round(n / 2) * 2);
}

export function calculateBitrate(settings: Pick<ExportSettings, 'width' | 'height' | 'fps' | 'quality'>) {
  const pixels = settings.width * settings.height;
  const q = Math.max(0, Math.min(100, settings.quality)) / 100;
  // Tuned for better compression while preserving visual quality
  const bpp = 0.036 + q * 0.104;
  const bitrate = pixels * settings.fps * bpp;
  return Math.round(Math.max(1_200_000, Math.min(80_000_000, bitrate)));
}

export function audioBitrateFor(quality: number) {
  if (quality < 33) return 128_000;
  if (quality < 70) return 192_000;
  return 256_000;
}

export function estimateFileSize(settings: ExportSettings, duration: number, hasAudio: boolean) {
  const video = calculateBitrate(settings) / 8;
  const audio = hasAudio ? audioBitrateFor(settings.quality) / 8 : 0;
  return Math.round((video + audio) * Math.max(0, duration));
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

async function videoSupported(
  config: VideoEncoderConfig,
): Promise<VideoEncoderConfig | null> {
  try {
    const support = await VideoEncoder.isConfigSupported(config);
    if (support.supported) return (support.config as VideoEncoderConfig | undefined) ?? config;
  } catch {
    /* unsupported */
  }
  return null;
}

async function audioSupported(
  config: AudioEncoderConfig,
): Promise<AudioEncoderConfig | null> {
  try {
    const support = await AudioEncoder.isConfigSupported(config);
    if (support.supported) return (support.config as AudioEncoderConfig | undefined) ?? config;
  } catch {
    /* unsupported */
  }
  return null;
}

async function pickCodecs(
  settings: ExportSettings,
  width: number,
  height: number,
  hasAudio: boolean,
  forceContainer: ExportSettings['format'],
): Promise<CodecChoice> {
  const order: Array<'mp4' | 'webm'> =
    forceContainer === 'mp4' ? ['mp4'] : forceContainer === 'webm' ? ['webm'] : ['mp4', 'webm'];
  const bitrate = calculateBitrate(settings);
  const audioBitrate = audioBitrateFor(settings.quality);
  const reasons: string[] = [];

  for (const container of order) {
    if (container === 'mp4') {
      const videoCandidates = [
        'avc1.640034', // H.264 High 5.2
        'avc1.640033', // High 5.1
        'avc1.640032', // High 5.0
        'avc1.64002A', // High 4.2
        'avc1.640029', // High 4.1
        'avc1.640028', // High 4.0
        'avc1.4D402A', // Main 4.2
        'avc1.4D4029', // Main 4.1
        'avc1.4D4028', // Main 4.0
        'avc1.42E02A', // Baseline 4.2
        'avc1.42E01F', // Baseline 3.1
        'avc1.42002A', // Baseline 4.2 alt
        'avc1.420028', // Baseline 4.0
        'avc1.42001F', // Baseline 3.1 alt
      ];
      let videoConfig: VideoEncoderConfig | null = null;
      for (const codec of videoCandidates) {
        const base: VideoEncoderConfig = {
          codec,
          width,
          height,
          bitrate,
          framerate: settings.fps,
          avc: { format: 'avc' },
          ...( { bitrateMode: 'variable' } as any ),
        };
        const variants: VideoEncoderConfig[] = [
          { ...base, hardwareAcceleration: 'prefer-hardware', latencyMode: 'realtime' },
          { ...base, hardwareAcceleration: 'prefer-hardware' },
          { ...base, hardwareAcceleration: 'prefer-hardware', latencyMode: 'quality' },
          { ...base, latencyMode: 'realtime' },
          { ...base },
          { ...base, hardwareAcceleration: 'prefer-software' },
        ];
        for (const cfg of variants) {
          const supported = await videoSupported(cfg);
          if (supported) {
            videoConfig = { ...cfg, ...supported, avc: { format: 'avc' } };
            break;
          }
        }
        if (videoConfig) break;
      }
      if (!videoConfig) {
        reasons.push(`MP4 video encoder not supported for ${width}x${height}@${settings.fps}`);
        continue;
      }
      let audioConfig: AudioEncoderConfig | null = null;
      if (hasAudio && typeof AudioEncoder !== 'undefined') {
        const audioCandidates: AudioEncoderConfig[] = [
          { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: audioBitrate },
          { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 },
        ];
        for (const cfg of audioCandidates) {
          const supported = await audioSupported(cfg);
          if (supported) {
            audioConfig = { ...cfg, ...supported };
            break;
          }
        }
      }
      if (hasAudio && !audioConfig) {
        reasons.push('MP4 AAC audio encoder not supported');
        continue;
      }
      return {
        container,
        videoConfig,
        muxerVideoCodec: 'avc',
        audioConfig,
        muxerAudioCodec: 'aac',
      };
    } else {
      const videoCandidates = ['vp09.00.10.08', 'vp09.00.41.08', 'vp8'];
      let videoConfig: VideoEncoderConfig | null = null;
      let muxerVideoCodec: 'V_VP9' | 'V_VP8' = 'V_VP9';
      for (const codec of videoCandidates) {
        const base: VideoEncoderConfig = {
          codec,
          width,
          height,
          bitrate,
          framerate: settings.fps,
          ...( { bitrateMode: 'variable' } as any ),
        };
        const variants: VideoEncoderConfig[] = [
          { ...base, hardwareAcceleration: 'prefer-hardware', latencyMode: 'realtime' },
          { ...base, hardwareAcceleration: 'prefer-hardware' },
          { ...base, latencyMode: 'realtime' },
          { ...base },
          { ...base, latencyMode: 'quality' },
        ];
        for (const cfg of variants) {
          const supported = await videoSupported(cfg);
          if (supported) {
            videoConfig = { ...cfg, ...supported };
            muxerVideoCodec = codec.startsWith('vp09') ? 'V_VP9' : 'V_VP8';
            break;
          }
        }
        if (videoConfig) break;
      }
      if (!videoConfig) {
        reasons.push(`WebM video encoder not supported for ${width}x${height}@${settings.fps}`);
        continue;
      }
      let audioConfig: AudioEncoderConfig | null = null;
      if (hasAudio && typeof AudioEncoder !== 'undefined') {
        const audioCandidates: AudioEncoderConfig[] = [
          { codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: audioBitrate },
          { codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 },
        ];
        for (const cfg of audioCandidates) {
          const supported = await audioSupported(cfg);
          if (supported) {
            audioConfig = { ...cfg, ...supported };
            break;
          }
        }
      }
      if (hasAudio && !audioConfig) {
        reasons.push('WebM Opus audio encoder not supported');
        continue;
      }
      return {
        container,
        videoConfig,
        muxerVideoCodec,
        audioConfig,
        muxerAudioCodec: 'A_OPUS',
      };
    }
  }
  const detail = reasons.length ? ` (${reasons.join('; ')})` : '';
  throw new Error(
    `No supported encoder was found for these settings${detail}. Try Auto/WebM, a lower resolution, or Chrome/Edge.`,
  );
}

async function renderSegmentTo48k(
  buffer: AudioBuffer,
  start: number,
  duration: number,
): Promise<AudioBuffer> {
  const length = Math.max(1, Math.ceil(duration * 48000));
  const offline = new OfflineAudioContext(2, length, 48000);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start(0, Math.max(0, start), duration);
  return offline.startRendering();
}

async function waitForQueue(
  encoder: VideoEncoder | AudioEncoder,
  max: number,
): Promise<void> {
  let guard = 0;
  while (encoder.encodeQueueSize > max) {
    await wait(2);
    guard++;
    if (guard > 6000) break;
  }
}

export async function exportVisualizer(options: ExportOptions): Promise<ExportResult> {
  const { project, settings, audioBuffer, onProgress, shouldCancel } = options;
  if (typeof VideoEncoder === 'undefined') {
    return exportRealtime(options);
  }

  const startedAt = performance.now();
  const width = even(settings.width);
  const height = even(settings.height);
  const fps = Math.max(12, Math.round(settings.fps));
  const start = Math.max(0, Math.min(settings.rangeStart, settings.rangeEnd - 0.1));
  const end = Math.max(start + 0.1, settings.rangeEnd);
  const duration = end - start;
  const hasAudio = !!audioBuffer;
  const report = (p: Partial<ExportProgress>) => {
    onProgress?.({
      phase: 'preparing',
      progress: 0,
      frame: 0,
      totalFrames: Math.ceil(duration * fps),
      fps,
      etaSeconds: 0,
      message: '',
      ...p,
    });
  };

  const checkCancel = () => {
    if (shouldCancel?.()) throw new DOMException('Export cancelled', 'AbortError');
  };

  report({ phase: 'preparing', message: 'Checking encoders…', progress: 0.01 });
  const choice = await pickCodecs(settings, width, height, hasAudio, settings.format);
  const totalFrames = Math.ceil(duration * fps);
  const bitrate = calculateBitrate({ ...settings, width, height, fps });

  let analysis: Awaited<ReturnType<typeof analyzeAudio>> | null = null;
  if (hasAudio) {
    report({
      phase: 'analyzing',
      progress: 0.02,
      totalFrames,
      message: 'Analyzing waveform…',
    });
    analysis = await analyzeAudio(audioBuffer!, start, end, fps, (value) => {
      report({
        phase: 'analyzing',
        progress: 0.02 + value * 0.13,
        totalFrames,
        message: 'Analyzing waveform…',
      });
    });
    checkCancel();
  }

  const target =
    choice.container === 'mp4' ? new Mp4Target() : new WebmTarget();
  const muxer =
    choice.container === 'mp4'
      ? new Mp4Muxer({
          target: target as Mp4Target,
          video: { codec: 'avc', width, height },
          audio:
            hasAudio && choice.audioConfig
              ? {
                  codec: 'aac',
                  numberOfChannels: 2,
                  sampleRate: choice.audioConfig.sampleRate ?? 48000,
                }
              : undefined,
          fastStart: 'in-memory',
          firstTimestampBehavior: 'offset',
        })
      : new WebmMuxer({
          target: target as WebmTarget,
          video: { codec: choice.muxerVideoCodec, width, height, frameRate: fps },
          audio:
            hasAudio && choice.audioConfig
              ? {
                  codec: 'A_OPUS',
                  numberOfChannels: 2,
                  sampleRate: choice.audioConfig.sampleRate ?? 48000,
                }
              : undefined,
          firstTimestampBehavior: 'offset',
        });

  let encoderError: Error | null = null;
  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => {
      try {
        muxer.addAudioChunk(chunk as never, meta);
      } catch (err) {
        encoderError = err as Error;
      }
    },
    error: (err) => {
      encoderError = err;
    },
  });
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        muxer.addVideoChunk(chunk as never, meta);
      } catch (err) {
        encoderError = err as Error;
      }
    },
    error: (err) => {
      encoderError = err;
    },
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const renderer = new VisualRenderer(canvas, { preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  renderer.setTurbo(settings.turbo);
  renderer.setTextScale(Math.min(3.2, Math.max(1.6, (height / 1080) * 2.4)));

  try {
    if (hasAudio && choice.audioConfig) {
      report({ phase: 'audio', progress: 0.16, totalFrames, message: 'Encoding audio…' });
      audioEncoder.configure(choice.audioConfig);
      const rendered = await renderSegmentTo48k(audioBuffer!, start, duration);
      const chunk = 4096;
      const left = rendered.getChannelData(0);
      const right = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : left;
      for (let offset = 0; offset < rendered.length; offset += chunk) {
        checkCancel();
        if (encoderError) throw encoderError;
        const n = Math.min(chunk, rendered.length - offset);
        const planar = new Float32Array(n * 2);
        planar.set(left.subarray(offset, offset + n), 0);
        planar.set(right.subarray(offset, offset + n), n);
        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: 48000,
          numberOfFrames: n,
          numberOfChannels: 2,
          timestamp: Math.round((offset / 48000) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
        await waitForQueue(audioEncoder, 24);
      }
      await audioEncoder.flush();
      if (encoderError) throw encoderError;
    }

    videoEncoder.configure(choice.videoConfig);

    const keyInterval = Math.max(1, Math.round(fps * 2));
    const frameStart = performance.now();
    let lastReport = 0;
    let reportedFrame = 0;
    const reusedSpectrum = new Float32Array(64);

    for (let i = 0; i < totalFrames; i++) {
      checkCancel();
      if (encoderError) throw encoderError;
      const time = start + i / fps;
      let frame: AudioFrameData;
      if (analysis) {
        const bi = Math.min(analysis.frames - 1, i);
        reusedSpectrum.set(analysis.spectrum.subarray(bi * 64, bi * 64 + 64));
        frame = {
          time,
          spectrum: reusedSpectrum,
          kick: analysis.kick[bi] ?? 0,
          bass: analysis.bass[bi] ?? 0,
          snare: analysis.snare[bi] ?? 0,
          low: analysis.low[bi] ?? 0,
          mid: analysis.mid[bi] ?? 0,
          high: analysis.high[bi] ?? 0,
          treble: analysis.treble[bi] ?? 0,
          volume: analysis.volume[bi] ?? 0,
          beat: analysis.beat[bi] ?? 0,
        };
      } else {
        frame = syntheticFrame(time);
      }

      renderer.render(project, frame, { watermark: settings.watermark });
      const vf = new VideoFrame(canvas, {
        timestamp: Math.round((i / fps) * 1_000_000),
        duration: Math.round(1_000_000 / fps),
      });
      videoEncoder.encode(vf, { keyFrame: i % keyInterval === 0 });
      vf.close();

      await waitForQueue(videoEncoder, 24);

      const now = performance.now();
      if (now - lastReport > 90 || i === totalFrames - 1) {
        const elapsed = (now - frameStart) / 1000;
        const fpsActual = (i + 1) / Math.max(0.001, elapsed);
        const remaining = (totalFrames - i - 1) / Math.max(0.001, fpsActual);
        report({
          phase: 'rendering',
          progress: 0.18 + ((i + 1) / totalFrames) * 0.78,
          frame: i + 1,
          totalFrames,
          fps: fpsActual,
          etaSeconds: remaining,
          message: `Rendering frame ${i + 1} / ${totalFrames}`,
        });
        lastReport = now;
        reportedFrame = i;
      }
    }
    void reportedFrame;

    report({ phase: 'finalizing', progress: 0.97, totalFrames, message: 'Finalizing file…', fps: 0 });
    await videoEncoder.flush();
    if (encoderError) throw encoderError;
    muxer.finalize();
    audioEncoder.close();
    videoEncoder.close();
    const buffer = (target as Mp4Target | WebmTarget).buffer;
    const blob = new Blob([buffer], {
      type: choice.container === 'mp4' ? 'video/mp4' : 'video/webm',
    });
    const slug = (project.name || 'visual')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    const filename = `${slug || 'visual'}-${width}x${height}-${fps}fps.${choice.container}`;
    report({
      phase: 'done',
      progress: 1,
      totalFrames,
      message: 'Export complete',
      etaSeconds: 0,
      frame: totalFrames,
    });
    return {
      blob,
      filename,
      size: blob.size,
      format: choice.container,
      width,
      height,
      duration,
      elapsed: (performance.now() - startedAt) / 1000,
      realtime: false,
    };
  } catch (err) {
    try {
      audioEncoder.close();
    } catch {
      /* noop */
    }
    try {
      videoEncoder.close();
    } catch {
      /* noop */
    }
    if ((err as Error).name === 'AbortError') {
      report({ phase: 'cancelled', message: 'Export cancelled' });
    } else {
      report({ phase: 'error', message: (err as Error).message });
    }
    throw err;
  } finally {
    renderer.dispose();
  }
}

/** Realtime MediaRecorder fallback for browsers without WebCodecs. */
export async function exportRealtime(options: ExportOptions): Promise<ExportResult> {
  const { project, settings, audioBuffer, onProgress, shouldCancel } = options;
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('This browser cannot encode video. Try Chrome or Edge.');
  }
  const width = even(settings.width);
  const height = even(settings.height);
  const fps = Math.max(12, Math.round(settings.fps));
  const start = Math.max(0, Math.min(settings.rangeStart, settings.rangeEnd - 0.1));
  const end = Math.max(start + 0.25, settings.rangeEnd);
  const duration = end - start;
  const startedAt = performance.now();
  const report = (p: Partial<ExportProgress>) =>
    onProgress?.({
      phase: 'rendering',
      progress: 0,
      frame: 0,
      totalFrames: Math.ceil(duration * fps),
      fps,
      etaSeconds: duration,
      message: '',
      ...p,
    });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const renderer = new VisualRenderer(canvas, { preserveDrawingBuffer: false });
  renderer.setSize(width, height);
  renderer.setTurbo(settings.turbo);
  renderer.setTextScale(Math.min(3.2, Math.max(1.6, (height / 1080) * 2.4)));
  const ctx = new AudioContext({ sampleRate: 48000 });
  await ctx.resume();
  const stream = canvas.captureStream(fps);
  let source: AudioBufferSourceNode | null = null;
  let analyser: AnalyserNode | null = null;
  if (audioBuffer) {
    source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0.72;
    analyser.minDecibels = -88;
    analyser.maxDecibels = -16;
    const dest = ctx.createMediaStreamDestination();
    source.connect(analyser);
    analyser.connect(dest);
    for (const track of dest.stream.getAudioTracks()) stream.addTrack(track);
  }

  const webmMimes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mp4Mimes = audioBuffer
    ? [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4;codecs=avc1.42E01E',
        'video/mp4',
      ]
    : ['video/mp4;codecs=avc1.42E01E', 'video/mp4'];
  const preferredMimes =
    settings.format === 'mp4'
      ? mp4Mimes
      : settings.format === 'webm'
        ? webmMimes
        : [...mp4Mimes, ...webmMimes];
  const mime = preferredMimes.find((type) => MediaRecorder.isTypeSupported(type));
  if (!mime) {
    throw new Error(
      settings.format === 'mp4'
        ? 'MP4 recording is not supported in this browser. Choose WebM or use Chrome/Edge with WebCodecs.'
        : 'No supported recording format in this browser.',
    );
  }
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: calculateBitrate({ ...settings, width, height, fps }),
    audioBitsPerSecond: audioBitrateFor(settings.quality),
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };

  const freq = new Uint8Array(analyser?.frequencyBinCount ?? 1024);
  const timeData = new Float32Array(4096);
  const spectrum = new Float32Array(64);
  const ranges: Array<[number, number]> = [];
  const sampleRate = ctx.sampleRate;
  for (let b = 0; b < 64; b++) {
    const f0 = 30 * Math.pow(16000 / 30, b / 64);
    const f1 = 30 * Math.pow(16000 / 30, (b + 1) / 64);
    const bins = analyser?.frequencyBinCount ?? 1024;
    const i0 = Math.max(0, Math.floor((f0 / (sampleRate / 2)) * bins));
    const i1 = Math.max(i0 + 1, Math.ceil((f1 / (sampleRate / 2)) * bins));
    ranges.push([Math.min(i0, bins - 1), Math.min(i1, bins)]);
  }

  let kickBaseline = 0;
  let prevKickRaw = 0;
  let kickPeak = 0;
  let kickEnv = 0;
  let lastKickAt = -99;
  let lastSampleAt = 0;
  let kickFrames = 0;

  const sample = (time: number): AudioFrameData => {
    if (!analyser) {
      const s = syntheticFrame(time);
      return s;
    }
    analyser.getByteFrequencyData(freq);
    analyser.getFloatTimeDomainData(timeData);
    let rms = 0;
    for (let i = 0; i < timeData.length; i++) rms += timeData[i] * timeData[i];
    rms = Math.sqrt(rms / timeData.length);
    let bass = 0;
    let kickSum = 0;
    let mid = 0;
    let treble = 0;
    for (let b = 0; b < 64; b++) {
      const [i0, i1] = ranges[b];
      let peak = 0;
      for (let i = i0; i < i1; i++) peak = Math.max(peak, freq[i]);
      spectrum[b] = Math.pow(peak / 255, 1.18);
      if (b < 5) kickSum += spectrum[b] / 5;
      if (b < 9) bass += spectrum[b] / 9;
      else if (b < 28) mid += spectrum[b] / 19;
      else if (b < 50) treble += spectrum[b] / 22;
    }
    const bassVal = Math.min(1, bass * 1.6);
    const midVal = Math.min(1, mid * 1.9);
    const highVal = Math.min(1, treble * 2.1);
    const snareVal = Math.min(1, midVal * 0.6 + highVal * 0.5);

    // Kick: only hard sub transients; slow baseline rejects sustained bass.
    const kickRaw = Math.min(1, kickSum * 2.5);
    if (kickFrames++ === 0) { kickBaseline = kickRaw; prevKickRaw = kickRaw; }
    const dt = Math.min(0.1, Math.max(0.004, time - lastSampleAt || 1 / 60));
    lastSampleAt = time;
    const kickFlux = Math.max(0, kickRaw - prevKickRaw);
    prevKickRaw = kickRaw;
    kickBaseline += (kickRaw - kickBaseline) * (kickRaw > kickBaseline ? 0.05 : 0.11);
    const kickTransient = Math.max(0, kickRaw - kickBaseline);
    kickPeak = Math.max(kickTransient, kickPeak * Math.exp(-dt / 1.3));
    const hardEnough = kickPeak < 0.02 || kickTransient >= kickPeak * 0.47;
    const kickOn =
      kickFlux > 0.012 &&
      kickRaw > 0.316 &&
      kickTransient > 0.06 &&
      hardEnough &&
      time - lastKickAt > 0.16 &&
      kickRaw * 0.9 + kickTransient * 2.0 > snareVal * 0.85;
    if (kickOn) lastKickAt = time;
    kickEnv = kickOn
      ? Math.max(kickEnv * Math.exp(-dt * 8), Math.min(1, kickRaw * 0.5 + kickTransient * 3.0))
      : kickEnv * Math.exp(-dt * 8);
    const kickVal = kickEnv;

    return {
      time,
      spectrum,
      kick: kickVal,
      bass: bassVal,
      snare: snareVal,
      low: Math.min(1, bassVal * 0.8 + kickVal * 0.4),
      mid: midVal,
      high: highVal,
      treble: highVal,
      volume: Math.min(1, rms * 8),
      beat: Math.min(1, bassVal * 0.9),
    };
  };

  report({ phase: 'rendering', progress: 0.01, message: 'Realtime recording started…' });
  recorder.start(250);
  const t0 = performance.now();
  if (source) source.start(0, start, duration);

  const result = await new Promise<ExportResult>((resolve, reject) => {
    let raf = 0;
    const tick = () => {
      if (shouldCancel?.()) {
        recorder.stop();
        cancelAnimationFrame(raf);
        reject(new DOMException('Export cancelled', 'AbortError'));
        return;
      }
      const now = performance.now();
      const time = start + Math.min(duration, (now - t0) / 1000);
      const frame = sample(time);
      renderer.render(project, frame, { watermark: settings.watermark });
      const progress = Math.min(1, (now - t0) / 1000 / duration);
      report({
        phase: 'rendering',
        progress: 0.02 + progress * 0.94,
        frame: Math.floor(progress * duration * fps),
        totalFrames: Math.ceil(duration * fps),
        fps,
        etaSeconds: Math.max(0, duration - (now - t0) / 1000),
        message: 'Realtime recording — this browser lacks fast WebCodecs export',
      });
      if (time >= end - 0.001) {
        recorder.stop();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    recorder.onstop = () => {
      cancelAnimationFrame(raf);
      const blob = new Blob(chunks, { type: mime.startsWith('video/mp4') ? 'video/mp4' : 'video/webm' });
      const slug = (project.name || 'visual')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48);
      const container = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
      const filename = `${slug || 'visual'}-${width}x${height}.${container}`;
      resolve({
        blob,
        filename,
        size: blob.size,
        format: container,
        width,
        height,
        duration,
        elapsed: (performance.now() - startedAt) / 1000,
        realtime: true,
      });
    };
    recorder.onerror = () => reject(new Error('Recording failed'));
    raf = requestAnimationFrame(tick);
  });

  try {
    source?.stop();
  } catch {
    /* noop */
  }
  ctx.close();
  renderer.dispose();
  report({ phase: 'done', progress: 1, message: 'Export complete' });
  return result;
}
