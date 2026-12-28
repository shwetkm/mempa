import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const eq = line.indexOf('=');
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !process.env[key] && val) process.env[key] = val;
  }
}

loadEnvFile(path.join(rootDir, '.env'));

const direction = process.argv[2] === 'down' ? 'down' : 'up';
const databaseUrl = (process.env.DATABASE_URL || process.env.NEON_DATABASE_URL || '').trim();

if (!databaseUrl) {
  console.error('Missing DATABASE_URL (or NEON_DATABASE_URL). Set it in .env or environment before running migrations.');
  process.exit(1);
}

const migrationsDir = path.join(__dirname, 'migrations');
const allFiles = fs
  .readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

const targetFiles =
  direction === 'down'
    ? allFiles.filter((f) => f.endsWith('_down.sql')).reverse()
    : allFiles.filter((f) => !f.endsWith('_down.sql'));

function splitStatements(sqlText) {
  // A `;` inside a $$ … $$ block belongs to that block, so only split outside them.
  const statements = [''];
  for (const part of sqlText.split(/(\$\$[\s\S]*?\$\$)/)) {
    if (part.startsWith('$$')) {
      statements[statements.length - 1] += part;
      continue;
    }
    const [first, ...rest] = part.split(/;\s*(?:\r?\n|$)/);
    statements[statements.length - 1] += first;
    statements.push(...rest);
  }
  return statements
    .map((s) =>
      s
        .split(/\r?\n/)
        .filter((l) => !l.trim().startsWith('--'))
        .join('\n')
        .trim(),
    )
    .filter(Boolean);
}

async function run() {
  let neonMod;
  try {
    neonMod = await import('@neondatabase/serverless');
  } catch {
    console.error('Install @neondatabase/serverless first: npm install @neondatabase/serverless');
    process.exit(1);
  }
  const sql = neonMod.neon(databaseUrl);
  for (const file of targetFiles) {
    const sqlText = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const statements = splitStatements(sqlText);
    console.log(`[mempa-migrate] Applying ${direction.toUpperCase()} ${file} (${statements.length} statements)…`);
    for (const stmt of statements) {
      await sql.query(stmt);
    }
  }
  console.log(`[mempa-migrate] Done (${targetFiles.length} migration file(s)).`);
}

run().catch((err) => {
  console.error('[mempa-migrate] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
