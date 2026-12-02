import type { Project } from './types';

export interface CommunityTemplate {
  id: string;
  name: string;
  creator: string;
  description: string;
  project: Project;
  thumbnail: string | null;
  approved?: boolean;
  publishedAt?: number;
  createdAt?: number;
}

export interface PendingTemplate extends CommunityTemplate {}

async function j<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try { const d = await res.json(); msg = d.error || msg; } catch {
      try { const t = await res.text(); if (t) msg = t.slice(0, 200); } catch {}
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function fetchTemplates() {
  return j<{ templates: CommunityTemplate[]; usage: Record<string, number> }>(
    await fetch('/api/templates'),
  );
}

export async function fetchAllTemplates(token: string) {
  return j<{ templates: CommunityTemplate[]; pending: PendingTemplate[]; usage: Record<string, number>; online: number }>(
    await fetch('/api/templates/all', { headers: { 'x-admin-token': token } }),
  );
}

export async function publishTemplate(payload: { name: string; creator: string; description: string; project: Project; thumbnail: string | null }) {
  return j<{ ok: boolean; id: string }>(
    await fetch('/api/templates/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  );
}

export async function useTemplate(id: string) {
  return j<{ ok: boolean; count: number }>(
    await fetch(`/api/templates/${encodeURIComponent(id)}/use`, { method: 'POST' }),
  );
}

export async function adminLogin(username: string, password: string) {
  return j<{ ok: boolean; token: string }>(
    await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
  );
}

export async function adminApprove(token: string, id: string) {
  return j<{ ok: boolean }>(await fetch(`/api/templates/${encodeURIComponent(id)}/approve`, { method: 'POST', headers: { 'x-admin-token': token } }));
}

export async function adminReject(token: string, id: string) {
  return j<{ ok: boolean }>(await fetch(`/api/templates/${encodeURIComponent(id)}/reject`, { method: 'POST', headers: { 'x-admin-token': token } }));
}

export async function adminDelete(token: string, id: string) {
  return j<{ ok: boolean }>(await fetch(`/api/templates/${encodeURIComponent(id)}/delete`, { method: 'POST', headers: { 'x-admin-token': token } }));
}

export async function adminCreate(token: string, payload: { name: string; creator: string; description: string; project: Project; thumbnail: string | null }) {
  return j<{ ok: boolean }>(await fetch('/api/templates/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
    body: JSON.stringify(payload),
  }));
}

export async function adminUpdate(token: string, id: string, payload: { name?: string; creator?: string; description?: string; project?: Project; thumbnail?: string | null }) {
  return j<{ ok: boolean }>(await fetch(`/api/templates/${encodeURIComponent(id)}/update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
    body: JSON.stringify(payload),
  }));
}

export async function sendPresence(id: string) {
  try {
    await fetch('/api/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
  } catch {}
}

export function getPresenceId() {
  const k = 'ddpv.presence.id';
  let v = localStorage.getItem(k);
  if (!v) { v = `p_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`; localStorage.setItem(k, v); }
  return v;
}
