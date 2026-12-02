import pg from 'pg';

const { Pool } = pg;

const baseConfig = {
  host: process.env.DB_HOST || 'db.fr-roub1.bengt.wasmernet.com',
  port: Number(process.env.DB_PORT || 20184),
  database: process.env.DB_NAME || 'User_Accounts',
  user: process.env.DB_USERNAME || 'user_2db1b85b',
  password: process.env.DB_PASSWORD || 'pw_xmWKMNb0kE4njorlEIwcFxh3O0MMn3a0',
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
};

let pool = null;
let ready = false;

function makePool(ssl) {
  return new Pool({ ...baseConfig, ssl });
}

async function tryInit(ssl) {
  const p = makePool(ssl);
  const client = await p.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        created_at BIGINT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS user_sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        exp BIGINT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS user_projects (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        project JSONB NOT NULL,
        thumbnail TEXT,
        updated_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS user_projects_user_updated_idx ON user_projects(user_id, updated_at DESC);
      CREATE TABLE IF NOT EXISTS visitors (
        id TEXT PRIMARY KEY,
        first_seen BIGINT NOT NULL,
        last_seen BIGINT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS site_stats (
        key TEXT PRIMARY KEY,
        value BIGINT NOT NULL
      );
      INSERT INTO site_stats(key, value) VALUES ('total_visitors', 0) ON CONFLICT (key) DO NOTHING;
    `);
    return p;
  } finally {
    client.release();
  }
}

export async function initDb() {
  const sslEnv = process.env.DB_SSL;
  const modes = [];
  if (sslEnv === 'false') modes.push(false);
  else if (sslEnv === 'true') modes.push({ rejectUnauthorized: false });
  else modes.push(
    { rejectUnauthorized: false },
    { rejectUnauthorized: false, minVersion: 'TLSv1.2' },
    { rejectUnauthorized: false, servername: baseConfig.host },
    false,
  );

  let lastErr;
  for (const ssl of modes) {
    try {
      const p = await tryInit(ssl);
      pool = p;
      pool.on('error', (err) => console.error('[db] pool error', err.message));
      ready = true;
      console.log(`[db] connected and initialized (ssl=${ssl ? 'on' : 'off'})`);
      return;
    } catch (err) {
      lastErr = err;
      try { await pool?.end(); } catch {}
      pool = null;
    }
  }
  throw lastErr;
}

export function dbReady() { return ready; }
export function getPool() { return pool; }

export async function q(text, params = []) {
  if (!pool) throw new Error('Database not ready');
  return pool.query(text, params);
}