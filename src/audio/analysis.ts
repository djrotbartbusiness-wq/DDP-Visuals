import type { AudioAnalysis } from '../types';

interface WorkerDone {
  type: 'done';
  frames: number;
  spectrum: Float32Array;
  kick: Float32Array;
  bass: Float32Array;
  snare: Float32Array;
  low: Float32Array;
  mid: Float32Array;
  high: Float32Array;
  treble: Float32Array;
  volume: Float32Array;
  beat: Float32Array;
}

export function analyzeAudio(
  buffer: AudioBuffer,
  start: number,
  end: number,
  fps: number,
  onProgress?: (value: number) => void,
): Promise<AudioAnalysis> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./spectrum.worker.ts', import.meta.url), {
      type: 'module',
    });
    const channels: Float32Array[] = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      channels.push(buffer.getChannelData(c).slice());
    }

    worker.onmessage = (
      event: MessageEvent<{ type: 'progress'; value?: number } | WorkerDone>,
    ) => {
      const data = event.data;
      if (data.type === 'progress') {
        onProgress?.(data.value ?? 0);
        return;
      }
      if (data.type === 'done') {
        worker.terminate();
        resolve({
          fps,
          frames: data.frames,
          spectrum: data.spectrum,
          kick: data.kick,
          bass: data.bass,
          snare: data.snare,
          low: data.low,
          mid: data.mid,
          high: data.high,
          treble: data.treble,
          volume: data.volume,
          beat: data.beat,
        });
      }
    };
    worker.onerror = (err) => {
      worker.terminate();
      reject(new Error(err.message || 'Audio analysis failed'));
    };
    worker.postMessage(
      { channels, sampleRate: buffer.sampleRate, start, end, fps },
      channels.map((c) => c.buffer),
    );
  });
}
