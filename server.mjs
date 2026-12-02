import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import puppeteer from 'puppeteer-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 200 * 1024 * 1024 } });
const PORT = Number(process.env.PORT || 4177);
const DIST = path.join(__dirname, 'dist');
const DATA_FILE = path.join(__dirname, 'data', 'templates-data.json');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe') : null,
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

function findChrome() {
  for (const p of CHROME_CANDIDATES) {
    if (p && existsSync(p)) return p;
  }
  return null;
}

function uid(prefix = 'tpl') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}${Date.now().toString(36).slice(-3)}`;
}

async function loadData() {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const d = JSON.parse(raw);
    return { templates: [], pending: [], usage: {}, adminSessions: {}, online: {}, users: [], userSessions: {}, userProjects: {}, ...d };
  } catch {
    return {
      templates: [],
      pending: [],
      usage: {},
      adminSessions: {},
      online: {},
      users: [],
      userSessions: {},
      userProjects: {},
    };
  }
}

async function saveData(data) {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

const onlineById = new Map();
function cleanupOnline() {
  const now = Date.now();
  for (const [id, t] of onlineById.entries()) {
    if (now - t > 30000) onlineById.delete(id);
  }
}
setInterval(cleanupOnline, 10000);

app.use(express.json({ limit: '50mb' }));

app.get('/api/health', (_req, res) => {
  cleanupOnline();
  res.json({ ok: true, serverExport: !!findChrome(), chrome: findChrome(), online: onlineById.size });
});

app.post('/api/presence', (req, res) => {
  const id = String(req.body?.id || '');
  if (id) onlineById.set(id, Date.now());
  cleanupOnline();
  res.json({ ok: true, online: onlineById.size });
});

app.post('/api/admin/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (username === 'rotbart01' && password === 'rotbart01') {
    const token = crypto.randomBytes(24).toString('hex');
    const data = await loadData();
    data.adminSessions = data.adminSessions || {};
    data.adminSessions[token] = Date.now() + 1000 * 60 * 60 * 8;
    await saveData(data);
    res.json({ ok: true, token });
  } else {
    res.status(401).json({ error: 'Invalid credentials' });
  }
});

async function requireAdmin(req, res, next) {
  const token = String(req.headers['x-admin-token'] || '');
  const data = await loadData();
  const exp = data.adminSessions?.[token];
  if (!exp || Date.now() > exp) {
    res.status(401).json({ error: 'Admin auth required' });
    return;
  }
  req._adminData = data;
  req._adminToken = token;
  next();
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(String(password), salt, 64).toString('hex');
  try { return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(test, 'hex')); } catch { return false; }
}
async function getUserFromReq(req) {
  const token = String(req.headers['x-user-token'] || '');
  if (!token) return null;
  const data = await loadData();
  const session = data.userSessions?.[token];
  if (!session || Date.now() > session.exp) return null;
  const user = (data.users || []).find(u => u.id === session.userId);
  if (!user) return null;
  return { token, user, data, session };
}

app.post('/api/user/register', async (req, res) => {
  const { username, password } = req.body || {};
  const u = String(username || '').trim().toLowerCase();
  const p = String(password || '');
  if (!/^[a-z0-9_-]{3,24}$/.test(u)) { res.status(400).json({ error: 'Username must be 3-24 chars: letters, numbers, _ -' }); return; }
  if (p.length < 4) { res.status(400).json({ error: 'Password must be at least 4 characters' }); return; }
  const data = await loadData();
  data.users = data.users || [];
  if (data.users.some(x => x.username === u)) { res.status(409).json({ error: 'Username already taken' }); return; }
  const user = { id: uid('usr'), username: u, password: hashPassword(p), createdAt: Date.now() };
  data.users.push(user);
  const token = crypto.randomBytes(24).toString('hex');
  data.userSessions = data.userSessions || {};
  data.userSessions[token] = { userId: user.id, exp: Date.now() + 1000 * 60 * 60 * 24 * 30 };
  await saveData(data);
  res.json({ ok: true, token, user: { id: user.id, username: user.username } });
});

app.post('/api/user/login', async (req, res) => {
  const { username, password } = req.body || {};
  const u = String(username || '').trim().toLowerCase();
  const p = String(password || '');
  const data = await loadData();
  const user = (data.users || []).find(x => x.username === u);
  if (!user || !verifyPassword(p, user.password)) { res.status(401).json({ error: 'Invalid username or password' }); return; }
  const token = crypto.randomBytes(24).toString('hex');
  data.userSessions = data.userSessions || {};
  data.userSessions[token] = { userId: user.id, exp: Date.now() + 1000 * 60 * 60 * 24 * 30 };
  await saveData(data);
  res.json({ ok: true, token, user: { id: user.id, username: user.username } });
});

app.get('/api/user/me', async (req, res) => {
  const auth = await getUserFromReq(req);
  if (!auth) { res.status(401).json({ error: 'Not logged in' }); return; }
  res.json({ ok: true, user: { id: auth.user.id, username: auth.user.username } });
});

app.post('/api/user/logout', async (req, res) => {
  const auth = await getUserFromReq(req);
  if (auth) {
    delete auth.data.userSessions[auth.token];
    await saveData(auth.data);
  }
  res.json({ ok: true });
});

app.get('/api/user/projects', async (req, res) => {
  const auth = await getUserFromReq(req);
  if (!auth) { res.status(401).json({ error: 'Not logged in' }); return; }
  const list = (auth.data.userProjects?.[auth.user.id] || []).map(p => ({ id: p.id, name: p.name, updatedAt: p.updatedAt, thumbnail: p.thumbnail || null }));
  list.sort((a,b)=> (b.updatedAt||0)-(a.updatedAt||0));
  res.json({ projects: list });
});

app.post('/api/user/projects', async (req, res) => {
  const auth = await getUserFromReq(req);
  if (!auth) { res.status(401).json({ error: 'Not logged in' }); return; }
  const { id, name, project, thumbnail } = req.body || {};
  if (!project) { res.status(400).json({ error: 'project required' }); return; }
  auth.data.userProjects = auth.data.userProjects || {};
  auth.data.userProjects[auth.user.id] = auth.data.userProjects[auth.user.id] || [];
  const list = auth.data.userProjects[auth.user.id];
  const pid = String(id || uid('uprj'));
  const existing = list.find(x => x.id === pid);
  const entry = { id: pid, name: String(name || project.name || 'Untitled'), project, thumbnail: thumbnail || existing?.thumbnail || null, updatedAt: Date.now() };
  if (existing) Object.assign(existing, entry); else list.unshift(entry);
  auth.data.userProjects[auth.user.id] = list.slice(0, 50);
  await saveData(auth.data);
  res.json({ ok: true, project: { id: entry.id, name: entry.name, updatedAt: entry.updatedAt, thumbnail: entry.thumbnail } });
});

app.get('/api/user/projects/:id', async (req, res) => {
  const auth = await getUserFromReq(req);
  if (!auth) { res.status(401).json({ error: 'Not logged in' }); return; }
  const id = String(req.params.id || '');
  const item = (auth.data.userProjects?.[auth.user.id] || []).find(x => x.id === id);
  if (!item) { res.status(404).json({ error: 'Not found' }); return; }
  res.json({ project: item });
});

app.delete('/api/user/projects/:id', async (req, res) => {
  const auth = await getUserFromReq(req);
  if (!auth) { res.status(401).json({ error: 'Not logged in' }); return; }
  const id = String(req.params.id || '');
  auth.data.userProjects = auth.data.userProjects || {};
  auth.data.userProjects[auth.user.id] = (auth.data.userProjects[auth.user.id] || []).filter(x => x.id !== id);
  await saveData(auth.data);
  res.json({ ok: true });
});

app.get('/api/templates', async (_req, res) => {
  const data = await loadData();
  const usage = data.usage || {};
  const templates = (data.templates || []).filter(t => t.approved !== false);
  templates.sort((a, b) => (usage[b.id] || 0) - (usage[a.id] || 0));
  res.json({ templates, usage });
});

app.get('/api/templates/all', requireAdmin, (req, res) => {
  const data = req._adminData;
  res.json({ templates: data.templates || [], pending: data.pending || [], usage: data.usage || {}, online: onlineById.size });
});

app.post('/api/templates/publish', async (req, res) => {
  const auth = await getUserFromReq(req);
  if (!auth) { res.status(401).json({ error: 'Login required to publish templates' }); return; }
  const { name, creator, description, project, thumbnail } = req.body || {};
  if (!name || !project) {
    res.status(400).json({ error: 'name and project required' });
    return;
  }
  const data = auth.data;
  const id = uid('pub');
  data.pending = data.pending || [];
  data.pending.push({ id, name, creator: String(creator || auth.user.username), description: description || '', project, thumbnail: thumbnail || null, createdAt: Date.now(), userId: auth.user.id });
  await saveData(data);
  res.json({ ok: true, id });
});

app.post('/api/templates/:id/use', async (req, res) => {
  const id = String(req.params.id || '');
  const data = await loadData();
  data.usage = data.usage || {};
  data.usage[id] = (data.usage[id] || 0) + 1;
  await saveData(data);
  res.json({ ok: true, count: data.usage[id] });
});

app.post('/api/templates/:id/approve', requireAdmin, async (req, res) => {
  const id = String(req.params.id || '');
  const data = req._adminData;
  data.pending = data.pending || [];
  const idx = data.pending.findIndex(p => p.id === id);
  if (idx < 0) { res.status(404).json({ error: 'Not found' }); return; }
  const item = data.pending.splice(idx, 1)[0];
  data.templates = data.templates || [];
  data.templates.push({
    id: uid('tpl'),
    name: item.name,
    creator: item.creator,
    description: item.description,
    project: item.project,
    thumbnail: item.thumbnail,
    approved: true,
    publishedAt: Date.now(),
  });
  await saveData(data);
  res.json({ ok: true });
});

app.post('/api/templates/:id/reject', requireAdmin, async (req, res) => {
  const id = String(req.params.id || '');
  const data = req._adminData;
  data.pending = (data.pending || []).filter(p => p.id !== id);
  await saveData(data);
  res.json({ ok: true });
});

app.post('/api/templates/:id/delete', requireAdmin, async (req, res) => {
  const id = String(req.params.id || '');
  const data = req._adminData;
  data.templates = (data.templates || []).filter(t => t.id !== id);
  await saveData(data);
  res.json({ ok: true });
});

app.post('/api/templates/create', requireAdmin, async (req, res) => {
  const { name, creator, description, project, thumbnail } = req.body || {};
  if (!name || !project) { res.status(400).json({ error: 'name, project required' }); return; }
  const data = req._adminData;
  data.templates = data.templates || [];
  data.templates.push({
    id: uid('tpl'),
    name,
    creator: creator || 'Admin',
    description: description || '',
    project,
    thumbnail: thumbnail || null,
    approved: true,
    publishedAt: Date.now(),
  });
  await saveData(data);
  res.json({ ok: true });
});

app.post('/api/templates/:id/update', requireAdmin, async (req, res) => {
  const id = String(req.params.id || '');
  const { name, creator, description, project, thumbnail } = req.body || {};
  const data = req._adminData;
  const t = (data.templates || []).find(x => x.id === id);
  if (!t) { res.status(404).json({ error: 'Not found' }); return; }
  if (name !== undefined) t.name = name;
  if (creator !== undefined) t.creator = creator;
  if (description !== undefined) t.description = description;
  if (project !== undefined) t.project = project;
  if (thumbnail !== undefined) t.thumbnail = thumbnail;
  await saveData(data);
  res.json({ ok: true });
});

// Export endpoint (existing)
app.post('/api/export', upload.single('audio'), async (req, res) => {
  const chrome = findChrome();
  if (!chrome) {
    res.status(503).json({ error: 'No Chrome/Edge found on server for server-side export.' });
    return;
  }
  let project, settings;
  try {
    project = JSON.parse(req.body.project || '{}');
    settings = JSON.parse(req.body.settings || '{}');
  } catch {
    res.status(400).json({ error: 'Invalid project or settings JSON.' });
    return;
  }
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dd-export-'));
  const audioFile = req.file ? path.join(tmpDir, `audio${path.extname(req.file.originalname) || '.bin'}`) : null;
  if (audioFile && req.file) await fs.writeFile(audioFile, req.file.buffer);
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath: chrome,
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--autoplay-policy=no-user-gesture-required'],
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 720 });
    const baseUrl = `http://127.0.0.1:${PORT}`;
    await page.goto(baseUrl, { waitUntil: 'networkidle2', timeout: 60000 });
    await page.waitForFunction(() => !!window.__DD_EXPORT__, { timeout: 60000 });
    let audioDataUrl = null;
    if (audioFile && req.file) {
      const b64 = req.file.buffer.toString('base64');
      audioDataUrl = `data:${req.file.mimetype || 'application/octet-stream'};base64,${b64}`;
    }
    const result = await page.evaluate(async ({ project, settings, audioDataUrl }) => {
      return await window.__DD_EXPORT__(project, settings, audioDataUrl);
    }, { project, settings, audioDataUrl });
    if (!result || !result.dataBase64) throw new Error(result?.error || 'Server export failed.');
    const buf = Buffer.from(result.dataBase64, 'base64');
    res.setHeader('Content-Type', result.mime || 'video/mp4');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename || 'export.mp4'}"`);
    res.send(buf);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    if (browser) await browser.close().catch(() => {});
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

if (existsSync(DIST)) {
  app.use(express.static(DIST));
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(DIST, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.type('text').send('dist/ not found. Run npm run build first, then npm start.');
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`DD PROD VISUALS server running on http://0.0.0.0:${PORT}`);
  console.log(`Chrome: ${findChrome() || 'not found'}`);
});