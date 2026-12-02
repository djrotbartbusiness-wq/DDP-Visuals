import type { Project } from './types';

const KEY = 'ddpv.project.v1';

export function saveProject(project: Project) {
  try {
    localStorage.setItem(KEY, JSON.stringify(project));
  } catch (err) {
    // Storage can overflow with large embedded photos. Keep the studio running.
    console.warn('Autosave skipped:', err);
  }
}

export function loadProject(): Project | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Project;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.layers)) return null;
    if (!parsed.designWidth || !parsed.designHeight) return null;
    if (!parsed.background || typeof parsed.background !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearSavedProject() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* noop */
  }
}

export function humanFileSize(bytes: number): string {
  if (!Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const f = Math.floor((seconds % 1) * 100);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${f.toString().padStart(2, '0')}`;
}

export function formatShortTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
