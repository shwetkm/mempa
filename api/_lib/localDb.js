import fs from 'node:fs';
import path from 'node:path';

/**
 * A real Postgres inside the app, for running Mempa on one computer without a hosted database.
 * It keeps its files in .data/, which is not in git. The live site always uses DATABASE_URL.
 */
const DIR = () => path.resolve(process.env.MEMPA_LOCAL_DB_DIR || '.data/mempa');

/** Two copies of the app writing to the same files would damage them, so only the first one opens it. */
function takeLock(dir) {
  const file = `${dir}.lock`;
  const owner = fs.existsSync(file) ? Number(fs.readFileSync(file, 'utf8')) : 0;
  if (owner && owner !== process.pid) {
    try {
      process.kill(owner, 0);
      return false;
    } catch {
      // The copy that held it is gone.
    }
  }
  fs.writeFileSync(file, String(process.pid));
  return true;
}

export function getLocalSql() {
  if (process.env.VERCEL) return Promise.resolve(null);
  return (globalThis.__mempaLocalSql ||= (async () => {
    const dir = DIR();
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    if (!takeLock(dir)) {
      console.warn('[phone call] another copy of Mempa is using the local database, so this one cannot save calls.');
      return null;
    }
    const { PGlite } = await import(/* @vite-ignore */ ['@electric-sql', 'pglite'].join('/'));
    const db = await PGlite.create(dir);
    for (const file of ['0009_mempa_phone_calls', '0010_mempa_credit_use', '0011_mempa_days_off']) {
      await db.exec(fs.readFileSync(path.resolve(`db/migrations/${file}.sql`), 'utf8'));
    }
    return async (parts, ...values) => (await db.sql(parts, ...values)).rows;
  })().catch((err) => {
    console.error('[phone call] local database:', err instanceof Error ? err.message : err);
    return null;
  }));
}
