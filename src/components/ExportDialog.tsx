import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  Film,
  Gauge,
  Loader2,
  Monitor,
  Rocket,
  Sparkles,
  X,
} from 'lucide-react';
import { useStudio } from '../store';
import { useUser } from '../userStore';
import { audioEngine, downloadBlob, isWebCodecsSupported } from '../engine/media';
import {
  calculateBitrate,
  estimateFileSize,
  exportRealtime,
  exportVisualizer,
  formatFileSize,
  type ExportProgress,
} from '../engine/export';
import type { ExportSettings } from '../types';
import { formatShortTime } from '../storage';
import { Toggle } from './ui';

function resolutionPresets(project: { designWidth: number; designHeight: number }) {
  const ar = project.designWidth / project.designHeight;
  if (ar < 0.9) {
    return [
      { label: '720p', width: 720, height: 1280, tag: 'Fast' },
      { label: '1080p', width: 1080, height: 1920, tag: 'Standard' },
      { label: '1440p', width: 1440, height: 2560, tag: 'Sharp' },
      { label: '4K', width: 2160, height: 3840, tag: 'Max' },
    ];
  }
  if (ar < 1.1) {
    return [
      { label: '720', width: 720, height: 720, tag: 'Fast' },
      { label: '1080', width: 1080, height: 1080, tag: 'Standard' },
      { label: '1440', width: 1440, height: 1440, tag: 'Sharp' },
      { label: '2160', width: 2160, height: 2160, tag: 'Max' },
    ];
  }
  return [
    { label: '720p', width: 1280, height: 720, tag: 'Fast' },
    { label: '1080p', width: 1920, height: 1080, tag: 'Standard' },
    { label: '1440p', width: 2560, height: 1440, tag: 'Sharp' },
    { label: '4K', width: 3840, height: 2160, tag: 'Max' },
  ];
}

function defaultSize(project: { designWidth: number; designHeight: number }) {
  const ar = project.designWidth / project.designHeight;
  if (ar < 0.9) return { width: 1080, height: 1920 };
  if (ar < 1.1) return { width: 1080, height: 1080 };
  return { width: 1920, height: 1080 };
}

function formatEta(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  return `${Math.floor(seconds / 60)}m ${Math.ceil(seconds % 60)}s`;
}

async function serverAvailable(): Promise<boolean> {
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    if (!res.ok) return false;
    const data = await res.json();
    return !!data.serverExport;
  } catch {
    return false;
  }
}

function audioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const samples = buffer.length * numChannels;
  const blockAlign = (numChannels * bitDepth) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples * (bitDepth / 8);
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);
  const writeStr = (off: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  const channels = Array.from({ length: numChannels }, (_, i) => buffer.getChannelData(i));
  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] ?? 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([out], { type: 'audio/wav' });
}

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useStudio((s) => s.project);
  const audioDuration = useStudio((s) => s.audioDuration);
  const hasAudio = useStudio((s) => s.hasAudio);
  const user = useUser((s) => s.user);
  const audioName = useStudio((s) => s.audioName);

  const [settings, setSettings] = useState<ExportSettings>(() => {
    const size = defaultSize(project);
    return {
      format: 'mp4',
      width: size.width,
      height: size.height,
      fps: 60,
      quality: 72,
      rangeStart: 0,
      rangeEnd: audioDuration > 0 ? audioDuration : 20,
      turbo: false,
      watermark: project.watermark,
    };
  });
  const [customSize, setCustomSize] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    size: number;
    filename: string;
    elapsed: number;
    realtime: boolean;
    format: 'mp4' | 'webm';
  } | null>(null);
  const cancelRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const supported = useMemo(() => isWebCodecsSupported(), []);

  useEffect(() => {
    if (audioDuration > 0) {
      setSettings((s) => ({
        ...s,
        rangeEnd: Math.min(s.rangeEnd, audioDuration),
        rangeStart: Math.min(s.rangeStart, Math.max(0, audioDuration - 0.5)),
      }));
    }
  }, [audioDuration]);

  useEffect(() => {
    if (!user) {
      setSettings((s) => {
        if (s.width * s.height <= 1280 * 720) return s;
        const p = resolutionPresets(project).find(r => r.width * r.height <= 1280 * 720) || { width: 1280, height: 720 };
        return { ...s, width: p.width, height: p.height };
      });
      setCustomSize(false);
    }
  }, [user, project]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase !== 'busy') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, phase]);

  const duration = Math.max(0.1, settings.rangeEnd - settings.rangeStart);
  const estimate = estimateFileSize(settings, duration, hasAudio);
  const bitrate = calculateBitrate(settings);
  const rangeValid = settings.rangeEnd > settings.rangeStart;
  const presets = useMemo(() => resolutionPresets(project), [project.designWidth, project.designHeight]);

  const setPreset = (width: number, height: number) => {
    setCustomSize(false);
    setSettings((s) => ({ ...s, width, height }));
  };

  const startExport = async () => {
    if (!rangeValid) {
      setError('Range end must be after range start.');
      setPhase('error');
      return;
    }
    cancelRef.current = false;
    abortRef.current?.abort();
    abortRef.current = new AbortController();
    setError(null);
    setResult(null);
    setPhase('busy');
    setProgress({
      phase: 'preparing',
      progress: 0,
      frame: 0,
      totalFrames: 0,
      fps: 0,
      etaSeconds: 0,
      message: 'Preparing…',
    });
    const buffer = audioEngine.getAudioBuffer();
    const finalSettings = { ...settings, watermark: settings.watermark && project.watermark };
    const startedAt = performance.now();
    try {
      const useServer = await serverAvailable();
      if (useServer) {
        setProgress({
          phase: 'rendering',
          progress: 0.15,
          frame: 0,
          totalFrames: 0,
          fps: 0,
          etaSeconds: 0,
          message: 'Rendering on server…',
        });
        const fd = new FormData();
        fd.append('project', JSON.stringify(project));
        fd.append('settings', JSON.stringify(finalSettings));
        if (buffer) {
          const wav = audioBufferToWav(buffer);
          fd.append('audio', new File([wav], 'audio.wav', { type: 'audio/wav' }));
        }
        const res = await fetch('/api/export', {
          method: 'POST',
          body: fd,
          signal: abortRef.current.signal,
        });
        if (!res.ok) {
          let msg = 'Server export failed.';
          try {
            const j = await res.json();
            msg = j.error || msg;
          } catch {
            msg = await res.text().catch(() => msg);
          }
          throw new Error(msg);
        }
        const blob = await res.blob();
        const disposition = res.headers.get('content-disposition') || '';
        const match = disposition.match(/filename="([^"]+)"/);
        const filename = match?.[1] || `export.${finalSettings.format === 'webm' ? 'webm' : 'mp4'}`;
        const fmt = blob.type.includes('webm') ? 'webm' : 'mp4';
        const output = {
          size: blob.size,
          filename,
          elapsed: (performance.now() - startedAt) / 1000,
          realtime: false,
          format: fmt as 'mp4' | 'webm',
        };
        setResult(output);
        setPhase('done');
        downloadBlob(blob, filename);
        return;
      }

      const args = {
        project,
        settings: finalSettings,
        audioBuffer: buffer,
        onProgress: (p: ExportProgress) => setProgress(p),
        shouldCancel: () => cancelRef.current,
      };
      const output = supported ? await exportVisualizer(args) : await exportRealtime(args);
      setResult({
        size: output.size,
        filename: output.filename,
        elapsed: output.elapsed,
        realtime: output.realtime,
        format: output.format,
      });
      setPhase('done');
      downloadBlob(output.blob, output.filename);
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setPhase('idle');
        setProgress(null);
      } else {
        setError((err as Error).message || 'Export failed');
        setPhase('error');
      }
    }
  };

  const cancel = () => {
    cancelRef.current = true;
    abortRef.current?.abort();
    setPhase('idle');
    setProgress(null);
  };

  return (
    <div className="modal-backdrop" onClick={() => phase !== 'busy' && onClose()}>
      <div className="export-modal" onClick={(e) => e.stopPropagation()}>
        <header className="export-modal__head">
          <div>
            <span className="panel-label">Export</span>
            <h2>Render your visual</h2>
          </div>
          <button className="icon-btn" onClick={onClose} disabled={phase === 'busy'} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        <div className="export-modal__body">
          {phase === 'idle' || phase === 'error' ? (
            <>
              <section className="export-section">
                <div className="export-section__head">
                  <Monitor size={15} />
                  <h3>Resolution</h3>
                  <span className="export-section__hint">
                    {settings.width}×{settings.height}
                  </span>
                </div>
                <div className="resolution-row">
                  {presets.map((r) => {
                    const active = !customSize && settings.width === r.width && settings.height === r.height;
                    const locked = !user && r.width * r.height > 1280 * 720;
                    return (
                      <button
                        key={r.label}
                        className={`resolution-btn ${active ? 'is-active' : ''} ${locked ? 'is-locked' : ''}`}
                        onClick={() => { if (locked) return; setPreset(r.width, r.height); }}
                        title={locked ? 'Login to export 1080p to 4K' : undefined}
                        disabled={locked}
                      >
                        <strong>{r.label}{locked ? ' 🔒' : ''}</strong>
                        <span>{r.tag}</span>
                        <small>
                          {r.width}×{r.height}
                        </small>
                      </button>
                    );
                  })}
                  <button
                    className={`resolution-btn ${customSize ? 'is-active' : ''} ${!user ? 'is-locked' : ''}`}
                    onClick={() => { if (!user) return; setCustomSize(true); }}
                    disabled={!user}
                    title={!user ? 'Login for custom/high-res export' : undefined}
                  >
                    <strong>Custom{!user ? ' 🔒' : ''}</strong>
                    <span>Free</span>
                    <small>any size</small>
                  </button>
                </div>
                {customSize ? (
                  <div className="custom-size">
                    <label>
                      <span>Width</span>
                      <input
                        className="input"
                        type="number"
                        value={settings.width}
                        min={64}
                        max={7680}
                        step={2}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, width: Math.max(64, Number(e.target.value) || 64) }))
                        }
                      />
                    </label>
                    <span className="custom-size__x">×</span>
                    <label>
                      <span>Height</span>
                      <input
                        className="input"
                        type="number"
                        value={settings.height}
                        min={64}
                        max={7680}
                        step={2}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, height: Math.max(64, Number(e.target.value) || 64) }))
                        }
                      />
                    </label>
                  </div>
                ) : null}
              </section>

              <section className="export-section">
                <div className="export-section__head">
                  <Gauge size={15} />
                  <h3>Quality priority</h3>
                  <span className="export-section__hint">{Math.round(settings.quality)} / 100</span>
                </div>
                <div className="quality-labels">
                  <span>Small file</span>
                  <span>Balanced</span>
                  <span>Max quality</span>
                </div>
                <input
                  className="range range--quality"
                  type="range"
                  min={0}
                  max={100}
                  value={settings.quality}
                  onChange={(e) => setSettings((s) => ({ ...s, quality: Number(e.target.value) }))}
                />
                <div className="stat-row">
                  <div>
                    <span>Video bitrate</span>
                    <strong>{Math.round(bitrate / 1_000_000)} Mbps</strong>
                  </div>
                  <div>
                    <span>Estimated size</span>
                    <strong>{formatFileSize(estimate)}</strong>
                  </div>
                  <div>
                    <span>Encoder</span>
                    <strong>{supported ? 'WebCodecs' : 'Realtime'}</strong>
                  </div>
                </div>
              </section>

              <section className="export-section">
                <div className="export-section__head">
                  <Film size={15} />
                  <h3>Format & timing</h3>
                  <span className="export-section__hint">
                    {settings.format === 'auto'
                      ? 'Best available'
                      : settings.format === 'mp4'
                        ? 'MP4 · H.264'
                        : 'WebM · VP9'}
                  </span>
                </div>
                <div className="export-grid">
                  <div className="segmented">
                    {(['auto', 'mp4', 'webm'] as const).map((f) => (
                      <button
                        key={f}
                        className={settings.format === f ? 'is-active' : ''}
                        onClick={() => setSettings((s) => ({ ...s, format: f }))}
                      >
                        {f === 'auto' ? 'Auto' : f.toUpperCase()}
                      </button>
                    ))}
                  </div>
                  <div className="segmented">
                    {[30, 60].map((fps) => (
                      <button
                        key={fps}
                        className={settings.fps === fps ? 'is-active' : ''}
                        onClick={() => setSettings((s) => ({ ...s, fps }))}
                      >
                        {fps} FPS
                      </button>
                    ))}
                  </div>
                </div>
                <div className="export-note">
                  {settings.format === 'mp4'
                    ? 'MP4 · H.264 + AAC — plays on phones, social platforms and editors.'
                    : settings.format === 'webm'
                      ? 'WebM · VP9 + Opus — efficient, best for the web.'
                      : 'Auto picks MP4 when supported, otherwise WebM.'}
                </div>
                <div className="range-row">
                  <label>
                    <span>Start {formatShortTime(settings.rangeStart)}</span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, hasAudio ? audioDuration : 300)}
                      step={0.1}
                      value={settings.rangeStart}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setSettings((s) => ({ ...s, rangeStart: Math.min(v, s.rangeEnd - 0.2) }));
                      }}
                    />
                  </label>
                  <label>
                    <span>End {formatShortTime(settings.rangeEnd)}</span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, hasAudio ? audioDuration : 300)}
                      step={0.1}
                      value={settings.rangeEnd}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setSettings((s) => ({ ...s, rangeEnd: Math.max(v, s.rangeStart + 0.2) }));
                      }}
                    />
                  </label>
                </div>
                <div className="export-note">
                  {hasAudio ? `${audioName} · ${formatShortTime(audioDuration)}` : 'No audio — visual-only render'}
                </div>
              </section>

              <section className="export-section export-section--compact">
                <div className="export-toggles">
                  <Toggle
                    label="Turbo render"
                    hint="Faster, lighter bloom pass"
                    checked={settings.turbo}
                    onChange={(turbo) => setSettings((s) => ({ ...s, turbo }))}
                  />
                  <Toggle
                    label="Watermark"
                    hint="DD PROD VISUALS · DJ ROTBART"
                    checked={settings.watermark}
                    onChange={(watermark) => setSettings((s) => ({ ...s, watermark }))}
                  />
                </div>
              </section>

              {!supported ? (
                <div className="export-warning">
                  <AlertTriangle size={15} />
                  <span>
                    WebCodecs isn't available. Export will fall back to realtime recording, which is
                    slower and tied to the clip length.
                  </span>
                </div>
              ) : null}

              {phase === 'error' && error ? (
                <div className="export-error">
                  <AlertTriangle size={15} />
                  <span>{error}</span>
                </div>
              ) : null}
            </>
          ) : null}

          {phase === 'busy' && progress ? (
            <div className="export-progress">
              <div className="export-progress__orb">
                <Loader2 size={28} className="spin" />
              </div>
              <h3>{progress.message || 'Rendering…'}</h3>
              <div className="progress-bar">
                <i style={{ width: `${Math.round(progress.progress * 100)}%` }} />
              </div>
              <div className="export-progress__stats">
                <div>
                  <span>Progress</span>
                  <strong>{Math.round(progress.progress * 100)}%</strong>
                </div>
                <div>
                  <span>Frames</span>
                  <strong>
                    {progress.frame} / {progress.totalFrames || '—'}
                  </strong>
                </div>
                <div>
                  <span>Speed</span>
                  <strong>{Math.round(progress.fps)} fps</strong>
                </div>
                <div>
                  <span>ETA</span>
                  <strong>{formatEta(progress.etaSeconds)}</strong>
                </div>
              </div>
              <button className="btn btn--ghost btn--sm" onClick={cancel}>
                Cancel render
              </button>
            </div>
          ) : null}

          {phase === 'done' && result ? (
            <div className="export-done">
              <span className="export-done__icon">
                <Check size={26} />
              </span>
              <h3>Export complete</h3>
              <p>{result.filename}</p>
              <div className="export-progress__stats">
                <div>
                  <span>File size</span>
                  <strong>{formatFileSize(result.size)}</strong>
                </div>
                <div>
                  <span>Render time</span>
                  <strong>{result.elapsed.toFixed(1)}s</strong>
                </div>
                <div>
                  <span>Format</span>
                  <strong>{result.format.toUpperCase()}</strong>
                </div>
                <div>
                  <span>Mode</span>
                  <strong>{result.realtime ? 'Realtime' : 'Hardware'}</strong>
                </div>
              </div>
              <button className="btn" onClick={onClose}>
                Back to studio
              </button>
            </div>
          ) : null}
        </div>

        <footer className="export-modal__foot">
          {phase === 'idle' || phase === 'error' ? (
            <>
              <button className="btn btn--ghost btn--sm" onClick={onClose}>
                Cancel
              </button>
              <button className="btn" onClick={() => void startExport()}>
                {settings.turbo ? <Rocket size={15} /> : <Sparkles size={15} />}
                Export {settings.format === 'auto' ? '' : `${settings.format.toUpperCase()} · `}
                {formatShortTime(duration)} · {formatFileSize(estimate)}
              </button>
            </>
          ) : phase === 'busy' ? (
            <span className="export-modal__foot-note">
              Keep this tab in focus for the fastest render.
            </span>
          ) : (
            <button className="btn btn--ghost btn--sm" onClick={onClose}>
              Close
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
