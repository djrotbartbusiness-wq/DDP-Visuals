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

const USER_TOKEN_KEY = 'ddpv.user.token';
export function getUserToken() { return localStorage.getItem(USER_TOKEN_KEY) || ''; }
export function setUserToken(token: string) { if (token) localStorage.setItem(USER_TOKEN_KEY, token); else localStorage.removeItem(USER_TOKEN_KEY); }

export async function publishTemplate(payload: { name: string; creator: string; description: string; project: Project; thumbnail: string | null }) {
  return j<{ ok: boolean; id: string }>(
    await fetch('/api/templates/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-token': getUserToken() },
      body: JSON.stringify(payload),
    }),
  );
}

export interface UserInfo { id: string; username: string; }

export async function userRegister(username: string, password: string, email: string) {
  return j<{ ok: boolean; needsConfirmation?: boolean; message?: string; token?: string; user?: UserInfo }>(await fetch('/api/user/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password, email }) }));
}
export async function userConfirm(token: string) {
  return j<{ ok: boolean; message?: string }>(await fetch('/api/user/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }));
}
export async function userLogin(username: string, password: string) {
  return j<{ ok: boolean; token: string; user: UserInfo }>(await fetch('/api/user/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) }));
}
export async function userMe() {
  return j<{ ok: boolean; user: UserInfo }>(await fetch('/api/user/me', { headers: { 'x-user-token': getUserToken() } }));
}
export async function userLogout() {
  return j<{ ok: boolean }>(await fetch('/api/user/logout', { method: 'POST', headers: { 'x-user-token': getUserToken() } }));
}
export async function listUserProjects() {
  return j<{ projects: Array<{ id: string; name: string; updatedAt: number; thumbnail: string | null }> }>(await fetch('/api/user/projects', { headers: { 'x-user-token': getUserToken() } }));
}
export async function saveUserProject(payload: { id?: string; name: string; project: Project; thumbnail?: string | null }) {
  return j<{ ok: boolean; project: { id: string; name: string; updatedAt: number; thumbnail: string | null } }>(await fetch('/api/user/projects', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-token': getUserToken() }, body: JSON.stringify(payload) }));
}
export async function getUserProject(id: string) {
  return j<{ project: { id: string; name: string; project: Project; thumbnail: string | null; updatedAt: number } }>(await fetch(`/api/user/projects/${encodeURIComponent(id)}`, { headers: { 'x-user-token': getUserToken() } }));
}
export async function deleteUserProject(id: string) {
  return j<{ ok: boolean }>(await fetch(`/api/user/projects/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'x-user-token': getUserToken() } }));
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
    const r = await fetch('/api/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
    if (r.ok) return await r.json() as { ok: boolean; online: number; totalVisitors?: number };
  } catch {}
  return null;
}

export async function fetchStats() {
  return j<{ ok: boolean; online: number; totalVisitors: number; totalUsers: number }>(await fetch('/api/stats'));
}

export async function adminListUsers(token: string) {
  return j<{ users: Array<{ id: string; username: string; createdAt: number }> }>(await fetch('/api/admin/users', { headers: { 'x-admin-token': token } }));
}
export async function adminCreateUser(token: string, username: string, password: string) {
  return j<{ ok: boolean; user: { id: string; username: string } }>(await fetch('/api/admin/users/create', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-token': token }, body: JSON.stringify({ username, password }) }));
}

export function getPresenceId() {
  const k = 'ddpv.presence.id';
  let v = localStorage.getItem(k);
  if (!v) { v = `p_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`; localStorage.setItem(k, v); }
  return v;
}
