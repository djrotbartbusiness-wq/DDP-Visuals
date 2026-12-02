import { exportVisualizer, exportRealtime } from './engine/export';
import { isWebCodecsSupported } from './engine/media';
import type { ExportSettings, Project } from './types';

async function decodeAudioDataUrl(dataUrl: string): Promise<AudioBuffer | null> {
  const res = await fetch(dataUrl);
  const buf = await res.arrayBuffer();
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    return await ctx.decodeAudioData(buf.slice(0));
  } finally {
    ctx.close().catch(() => {});
  }
}

function bufferToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

declare global {
  interface Window {
    __DD_EXPORT__?: (
      project: Project,
      settings: ExportSettings,
      audioDataUrl: string | null,
    ) => Promise<{ dataBase64: string; filename: string; mime: string } | { error: string }>;
  }
}

window.__DD_EXPORT__ = async (project, settings, audioDataUrl) => {
  try {
    const audioBuffer = audioDataUrl ? await decodeAudioDataUrl(audioDataUrl) : null;
    const out = isWebCodecsSupported()
      ? await exportVisualizer({ project, settings, audioBuffer })
      : await exportRealtime({ project, settings, audioBuffer });
    const dataBase64 = await bufferToBase64(out.blob);
    return { dataBase64, filename: out.filename, mime: out.blob.type };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
};