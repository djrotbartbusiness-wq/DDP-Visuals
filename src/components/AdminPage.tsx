import { useCallback, useEffect, useState } from 'react';
import { useStudio, normalizeProject } from '../store';
import {
  adminApprove, adminCreate, adminCreateUser, adminDelete, adminListUsers, adminLogin, adminReject, adminUpdate,
  fetchAllTemplates, type CommunityTemplate, type PendingTemplate,
} from '../api';
import { generateThumbnail } from '../thumbnail';
import { Brand } from './Brand';

const TOKEN_KEY = 'ddpv.admin.token';

export function AdminPage() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(0);
  const [templates, setTemplates] = useState<CommunityTemplate[]>([]);
  const [pending, setPending] = useState<PendingTemplate[]>([]);
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', creator: 'DJ ROTBART', description: '' });
  const [projectJson, setProjectJson] = useState('');
  const [users, setUsers] = useState<Array<{ id: string; username: string; createdAt: number }>>([]);
  const [newUser, setNewUser] = useState({ username: '', password: '' });

  const refresh = useCallback(async (t = token) => {
    if (!t) return;
    setBusy(true);
    try {
      const data = await fetchAllTemplates(t);
      setTemplates(data.templates || []);
      setPending(data.pending || []);
      setUsage(data.usage || {});
      setOnline(data.online || 0);
      setError('');
      try { const u = await adminListUsers(t); setUsers(u.users || []); } catch {}
    } catch (e: any) {
      const msg = e?.message || 'Failed to load';
      setError(msg === 'Failed to fetch' ? 'Cannot reach server API. Make sure the server is running (npm start).' : msg);
      if (String(msg).toLowerCase().includes('auth') || String(msg).includes('401')) {
        localStorage.removeItem(TOKEN_KEY);
        setToken('');
      }
    } finally { setBusy(false); }
  }, [token]);

  useEffect(() => { if (token) refresh(token); }, [token, refresh]);

  const doLogin = async () => {
    setBusy(true); setError('');
    try {
      const r = await adminLogin(username, password);
      localStorage.setItem(TOKEN_KEY, r.token);
      setToken(r.token);
    } catch (e: any) {
      const msg = e?.message || 'Login failed';
      if (msg === 'Failed to fetch') {
        setError('Cannot reach server API. Start the server with: npm start, then open the app on that server URL.');
      } else if (msg.includes('404')) {
        setError('Admin API not found (404). You are likely on a static/dev preview without the backend. Run: npm run build && npm start, then open http://localhost:4177/#/admin');
      } else {
        setError(msg);
      }
    }
    finally { setBusy(false); }
  };

  const logout = () => { localStorage.removeItem(TOKEN_KEY); setToken(''); };

  const readProjectFile = async (file: File) => {
    const text = await file.text();
    setProjectJson(text);
    try {
      const p = JSON.parse(text);
      if (p?.name && !form.name) setForm(f => ({ ...f, name: p.name }));
    } catch {}
  };

  const parseProject = () => {
    try { return normalizeProject(JSON.parse(projectJson)); } catch { return null; }
  };

  const createTemplate = async () => {
    const project = parseProject();
    if (!project || !form.name.trim()) { setError('Name and valid project JSON required'); return; }
    setBusy(true); setError('');
    try {
      const thumbnail = await generateThumbnail(project);
      await adminCreate(token, { name: form.name.trim(), creator: form.creator.trim() || 'Admin', description: form.description.trim(), project, thumbnail });
      setForm({ name: '', creator: 'DJ ROTBART', description: '' }); setProjectJson(''); setEditId(null);
      await refresh();
    } catch (e: any) { setError(e.message || 'Create failed'); }
    finally { setBusy(false); }
  };

  const saveEdit = async () => {
    if (!editId) return;
    const project = projectJson.trim() ? parseProject() : undefined;
    if (projectJson.trim() && !project) { setError('Invalid project JSON'); return; }
    setBusy(true); setError('');
    try {
      const thumbnail = project ? await generateThumbnail(project) : undefined;
      await adminUpdate(token, editId, { name: form.name.trim(), creator: form.creator.trim(), description: form.description.trim(), ...(project ? { project } : {}), ...(thumbnail !== undefined ? { thumbnail } : {}) });
      setEditId(null); setProjectJson('');
      await refresh();
    } catch (e: any) { setError(e.message || 'Update failed'); }
    finally { setBusy(false); }
  };

  const startEdit = (t: CommunityTemplate) => {
    setEditId(t.id);
    setForm({ name: t.name, creator: t.creator || '', description: t.description || '' });
    setProjectJson(JSON.stringify(t.project, null, 2));
  };

  const approve = async (id: string) => { setBusy(true); try { await adminApprove(token, id); await refresh(); } catch(e:any){setError(e.message)} finally{setBusy(false);} };
  const reject = async (id: string) => { setBusy(true); try { await adminReject(token, id); await refresh(); } catch(e:any){setError(e.message)} finally{setBusy(false);} };
  const del = async (id: string) => { if (!confirm('Delete this template?')) return; setBusy(true); try { await adminDelete(token, id); await refresh(); } catch(e:any){setError(e.message)} finally{setBusy(false);} };
  const regenThumb = async (t: CommunityTemplate) => {
    setBusy(true); setError('');
    try { const thumbnail = await generateThumbnail(t.project); await adminUpdate(token, t.id, { thumbnail }); await refresh(); }
    catch(e:any){setError(e.message||'Thumbnail failed')} finally{setBusy(false);}
  };

  const createUser = async () => {
    if (!newUser.username.trim() || !newUser.password.trim()) { setError('Username and password required'); return; }
    setBusy(true); setError('');
    try {
      await adminCreateUser(token, newUser.username.trim(), newUser.password);
      setNewUser({ username: '', password: '' });
      await refresh();
    } catch (e: any) { setError(e?.message || 'Failed to create user'); }
    finally { setBusy(false); }
  };

  const useCurrentProject = () => {
    const p = useStudio.getState().project;
    setProjectJson(JSON.stringify(p, null, 2));
    if (!form.name) setForm(f => ({ ...f, name: p.name }));
  };

  if (!token) {
    return (
      <div className="admin-page">
        <div className="admin-card admin-card--login">
          <Brand />
          <h1>Admin Access</h1>
          <p>Secret admin login for template management. Default: <strong>rotbart01</strong> / <strong>rotbart01</strong></p>
          <p style={{ fontSize: 12, color: '#778' }}>Requires the Node server API (`npm run build && npm start`).</p>
          {error && <div className="admin-error">{error}</div>}
          <form onSubmit={(e) => { e.preventDefault(); void doLogin(); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label>Username<input value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" /></label>
            <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" /></label>
            <div className="admin-row">
              <button className="btn" type="submit" disabled={busy}>{busy ? '...' : 'Login'}</button>
              <a className="btn btn--ghost" href="#/">Back</a>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const totalUses = Object.values(usage).reduce((a, b) => a + b, 0);

  return (
    <div className="admin-page">
      <div className="admin-shell">
        <header className="admin-header">
          <div><Brand /><span className="admin-badge">ADMIN DASHBOARD</span></div>
          <div className="admin-row">
            <button className="btn btn--ghost btn--sm" onClick={() => refresh()} disabled={busy}>Refresh</button>
            <button className="btn btn--ghost btn--sm" onClick={logout}>Logout</button>
            <a className="btn btn--sm" href="#/">Site</a>
          </div>
        </header>

        {error && <div className="admin-error">{error}</div>}

        <section className="admin-stats">
          <div className="admin-stat-card"><span>Online Users</span><strong>{online}</strong></div>
          <div className="admin-stat-card"><span>Published</span><strong>{templates.length}</strong></div>
          <div className="admin-stat-card"><span>Pending</span><strong>{pending.length}</strong></div>
          <div className="admin-stat-card"><span>Total Uses</span><strong>{totalUses}</strong></div>
        </section>

        <section className="admin-section">
          <h2>User Accounts ({users.length})</h2>
          <div className="admin-form" style={{ marginBottom: 14 }}>
            <div className="admin-row">
              <input placeholder="Username" value={newUser.username} onChange={e => setNewUser({ ...newUser, username: e.target.value })} />
              <input placeholder="Password" type="password" value={newUser.password} onChange={e => setNewUser({ ...newUser, password: e.target.value })} />
              <button className="btn btn--sm" onClick={createUser} disabled={busy}>Create User</button>
            </div>
          </div>
          <div className="admin-list">
            {users.length === 0 && <div className="admin-empty">No users yet.</div>}
            {users.map(u => (
              <div className="admin-item" key={u.id} style={{ gridTemplateColumns: '1fr auto' }}>
                <div className="admin-item__body">
                  <strong>{u.username}</strong>
                  <span>{new Date(u.createdAt).toLocaleString()}</span>
                </div>
                <span className="admin-badge">USER</span>
              </div>
            ))}
          </div>
        </section>

        <section className="admin-section">
          <h2>Pending Approvals ({pending.length})</h2>
          <div className="admin-list">
            {pending.length === 0 && <div className="admin-empty">No pending templates.</div>}
            {pending.map(p => (
              <div className="admin-item" key={p.id}>
                {p.thumbnail ? <img src={p.thumbnail} alt="" className="admin-thumb" /> : <div className="admin-thumb admin-thumb--empty">No thumb</div>}
                <div className="admin-item__body">
                  <strong>{p.name}</strong>
                  <span>by {p.creator}</span>
                  <small>{p.description}</small>
                </div>
                <div className="admin-row">
                  <button className="btn btn--sm" onClick={() => approve(p.id)} disabled={busy}>Approve</button>
                  <button className="btn btn--ghost btn--sm" onClick={() => reject(p.id)} disabled={busy}>Reject</button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="admin-section">
          <h2>{editId ? 'Edit Template' : 'Create Template'}</h2>
          <div className="admin-form">
            <label>Name<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
            <label>Creator<input value={form.creator} onChange={e => setForm({ ...form, creator: e.target.value })} /></label>
            <label>Description<input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
            <label>Project JSON
              <textarea value={projectJson} onChange={e => setProjectJson(e.target.value)} rows={8} placeholder="Paste project JSON or load file..." />
            </label>
            <div className="admin-row">
              <input type="file" accept=".json,application/json" onChange={e => { const f = e.target.files?.[0]; if (f) readProjectFile(f); e.currentTarget.value=''; }} />
              <button className="btn btn--ghost btn--sm" onClick={useCurrentProject} type="button">Use Current Studio Project</button>
            </div>
            <div className="admin-row">
              {editId ? (
                <>
                  <button className="btn" onClick={saveEdit} disabled={busy}>{busy ? '...' : 'Save Edit'}</button>
                  <button className="btn btn--ghost" onClick={() => { setEditId(null); setProjectJson(''); }} disabled={busy}>Cancel</button>
                </>
              ) : (
                <button className="btn" onClick={createTemplate} disabled={busy}>{busy ? '...' : 'Create & Publish'}</button>
              )}
            </div>
          </div>
        </section>

        <section className="admin-section">
          <h2>Published Templates ({templates.length})</h2>
          <div className="admin-list">
            {templates.length === 0 && <div className="admin-empty">No published community templates.</div>}
            {templates.map(t => (
              <div className="admin-item" key={t.id}>
                {t.thumbnail ? <img src={t.thumbnail} alt="" className="admin-thumb" /> : <div className="admin-thumb admin-thumb--empty">No thumb</div>}
                <div className="admin-item__body">
                  <strong>{t.name}</strong>
                  <span>by {t.creator} · uses: {usage[t.id] || 0}</span>
                  <small>{t.description}</small>
                </div>
                <div className="admin-row">
                  <button className="btn btn--ghost btn--sm" onClick={() => startEdit(t)} disabled={busy}>Edit</button>
                  <button className="btn btn--ghost btn--sm" onClick={() => regenThumb(t)} disabled={busy}>Thumbnail</button>
                  <button className="btn btn--ghost btn--sm" onClick={() => del(t.id)} disabled={busy}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
