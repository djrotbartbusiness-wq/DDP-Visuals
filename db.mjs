import mysql from 'mysql2/promise';
import crypto from 'crypto';

const baseConfig = {
  host: process.env.DB_HOST || 'db.fr-roub1.bengt.wasmernet.com',
  port: Number(process.env.DB_PORT || 20184),
  database: process.env.DB_NAME || 'accounts',
  user: process.env.DB_USERNAME || 'user_ef943a52',
  password: process.env.DB_PASSWORD || 'pw_rV9nUjmev3zYS2LGZ4hPET73ffhs3PwZ',
  connectTimeout: 10000,
  waitForConnections: true,
  connectionLimit: 5,
  queueLimit: 0,
};

let pool = null;
let ready = false;

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function toMysql(sql, params) {
  // Convert pg-style $1,$2 placeholders to mysql ? placeholders
  let i = 0;
  const outParams = [];
  const text = String(sql).replace(/\$(\d+)/g, (_, n) => {
    const idx = Number(n) - 1;
    outParams.push(params[idx]);
    i++;
    return '?';
  });
  // if no $n placeholders found, keep params as-is
  return { text, params: i > 0 ? outParams : params };
}

export async function initDb() {
  const cfg = { ...baseConfig };
  // try with SSL first, then without
  const modes = [
    { ...cfg, ssl: { rejectUnauthorized: false } },
    { ...cfg, ssl: undefined },
  ];
  let lastErr;
  for (const mode of modes) {
    let p;
    try {
      p = mysql.createPool(mode);
      const conn = await p.getConnection();
      try {
        await conn.query(`
          CREATE TABLE IF NOT EXISTS users (
            id VARCHAR(64) PRIMARY KEY,
            username VARCHAR(191) UNIQUE NOT NULL,
            email VARCHAR(191) NULL,
            password TEXT NOT NULL,
            email_verified TINYINT(1) NOT NULL DEFAULT 0,
            confirm_token VARCHAR(191) NULL,
            confirm_exp BIGINT NULL,
            created_at BIGINT NOT NULL
          )
        `);
        for (const sql of [
          "ALTER TABLE users ADD COLUMN email VARCHAR(191) NULL",
          "ALTER TABLE users ADD COLUMN email_verified TINYINT(1) NOT NULL DEFAULT 0",
          "ALTER TABLE users ADD COLUMN confirm_token VARCHAR(191) NULL",
          "ALTER TABLE users ADD COLUMN confirm_exp BIGINT NULL",
        ]) { try { await conn.query(sql); } catch {} }
        await conn.query(`
          CREATE TABLE IF NOT EXISTS user_sessions (
            token VARCHAR(191) PRIMARY KEY,
            user_id VARCHAR(64) NOT NULL,
            exp BIGINT NOT NULL,
            INDEX(user_id)
          )
        `);
        await conn.query(`
          CREATE TABLE IF NOT EXISTS user_projects (
            id VARCHAR(64) PRIMARY KEY,
            user_id VARCHAR(64) NOT NULL,
            name TEXT NOT NULL,
            project JSON NOT NULL,
            thumbnail LONGTEXT NULL,
            updated_at BIGINT NOT NULL,
            INDEX(user_id, updated_at)
          )
        `);
        await conn.query(`
          CREATE TABLE IF NOT EXISTS visitors (
            id VARCHAR(191) PRIMARY KEY,
            first_seen BIGINT NOT NULL,
            last_seen BIGINT NOT NULL
          )
        `);
        await conn.query(`
          CREATE TABLE IF NOT EXISTS site_stats (
            \`key\` VARCHAR(191) PRIMARY KEY,
            \`value\` BIGINT NOT NULL
          )
        `);
        await conn.query(`INSERT IGNORE INTO site_stats(\`key\`, \`value\`) VALUES ('total_visitors', 0)`);
        await conn.query(`
          CREATE TABLE IF NOT EXISTS admin (
            username VARCHAR(191) PRIMARY KEY,
            password TEXT NOT NULL
          )
        `);
        // Seed requested accounts
        await conn.query(`INSERT IGNORE INTO admin(username, password) VALUES ('admin', 'rotbart01')`);
        // Seed user account if not exists
        const [urows] = await conn.query('SELECT id FROM users WHERE username = ? LIMIT 1', ['remix']);
        if (!Array.isArray(urows) || urows.length === 0) {
          await conn.query('INSERT INTO users(id, username, email, password, email_verified, created_at) VALUES (?,?,?,?,?,?)', [
            'usr_' + crypto.randomBytes(8).toString('hex'),
            'remix',
            null,
            hashPassword('remix2026'),
            1,
            Date.now(),
          ]);
        } else {
          try { await conn.query('UPDATE users SET email_verified=1 WHERE username=? AND (email_verified IS NULL OR email_verified=0) AND email IS NULL', ['remix']); } catch {}
        }
      } finally {
        conn.release();
      }
      pool = p;
      ready = true;
      console.log(`[db] mysql connected and initialized (ssl=${mode.ssl ? 'on' : 'off'})`);
      return;
    } catch (err) {
      lastErr = err;
      try { await p?.end(); } catch {}
    }
  }
  throw lastErr;
}

export function dbReady() { return ready; }
export function getPool() { return pool; }

export async function q(text, params = []) {
  if (!pool) throw new Error('Database not ready');
  const { text: sql, params: p } = toMysql(text, params);
  const [rows] = await pool.query(sql, p);
  // Normalize to pg-like shape: { rows, rowCount }
  if (Array.isArray(rows)) return { rows, rowCount: rows.length };
  // For INSERT/UPDATE/DELETE mysql2 returns ResultSetHeader
  return { rows: [], rowCount: rows.affectedRows ?? 0, insertId: rows.insertId };
}
