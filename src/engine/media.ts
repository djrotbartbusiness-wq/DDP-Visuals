import { AudioEngine } from '../audio/AudioEngine';

export const audioEngine = new AudioEngine();

export async function fileToImage(
  file: File,
  maxSize = 1400,
): Promise<{ src: string; width: number; height: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not read image'));
      image.src = objectUrl;
    });
    const naturalW = img.naturalWidth || img.width || maxSize;
    const naturalH = img.naturalHeight || img.height || maxSize;
    const ratio = Math.min(1, maxSize / Math.max(naturalW, naturalH));
    const w = Math.max(1, Math.round(naturalW * ratio));
    const h = Math.max(1, Math.round(naturalH * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const hasAlpha = file.type === 'image/png' || file.type === 'image/svg+xml' || file.type === 'image/webp';
    const src = hasAlpha
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', 0.9);
    return { src, width: w, height: h };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export const isWebCodecsSupported = () =>
  typeof window !== 'undefined' &&
  'VideoEncoder' in window &&
  'AudioEncoder' in window;
