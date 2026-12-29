/**
 * A reader's library: one row per article, link, PDF or paper book (mempa.library_items), and one row for
 * everything else, such as shelves, goals and notes (mempa.library_state).
 * A book leaves only when the reader removes it, and even then its row is marked, not deleted.
 */
/** A reply can hold 4.5 MB. Counted in bytes: a Hindi letter takes three. */
const PAGE_BYTES = 2_500_000;

/** The same tables as db/migrations/0012_mempa_library_items.sql */
async function createTables(sql) {
  await sql`CREATE SCHEMA IF NOT EXISTS mempa`;
  await sql`
    CREATE TABLE IF NOT EXISTS mempa.library_items (
      user_id TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'digital_book',
      title TEXT NOT NULL, author TEXT NOT NULL DEFAULT '', url TEXT,
      status TEXT NOT NULL DEFAULT 'to_read', progress_pct INT NOT NULL DEFAULT 0,
      shelf_ids JSONB NOT NULL DEFAULT '[]', data JSONB NOT NULL,
      saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      deleted_at TIMESTAMPTZ, PRIMARY KEY (user_id, id)
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS mempa.library_state (
      user_id TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
}

async function withTables(sql, run) {
  try {
    return await run();
  } catch (err) {
    if (err?.code !== '42P01' && err?.code !== '3F000') throw err;
    // Two first visits at once can both try to create them. The second only needs them to exist.
    await createTables(sql).catch(() => {});
    return run();
  }
}

const iso = (value) => (value && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null);

function toRow(book) {
  const progress = Math.round(Math.min(100, Math.max(0, Number(book.progressPct) || 0)));
  return {
    id: String(book.id),
    kind: book.format || (book.sourceKind === 'web-article' ? 'web_article' : book.pdfStorageKey ? 'pdf' : 'digital_book'),
    title: String(book.title || 'Untitled'),
    author: String(book.author || ''),
    url: book.sourceUrl || null,
    status: book.archived ? 'archived' : book.finished || progress >= 100 ? 'finished' : progress > 0 ? 'reading' : 'to_read',
    progress_pct: progress,
    shelf_ids: (Array.isArray(book.collectionIds) ? book.collectionIds : [book.collectionId]).filter(Boolean),
    saved_at: iso(book.firstEncounteredAt),
    data: book,
  };
}

/**
 * Saves the books that changed, and the rest of the library when `state` is given, all or nothing.
 * Returns when it was saved, or null when another device saved after `baseAt`.
 */
export async function saveLibrary(sql, userId, { state = null, items = [], removed = [], baseAt = null }) {
  const rows = [...new Map(items.filter((b) => b?.id).map((b) => [String(b.id), toRow(b)])).values()];
  const gone = removed.map(String).filter((id) => !rows.some((r) => r.id === id));
  const base = iso(baseAt) || '1970-01-01T00:00:00.000Z';
  const saved = await withTables(sql, () => sql`
    WITH guard AS (
      INSERT INTO mempa.library_state AS s (user_id, data, updated_at)
      VALUES (${userId}, COALESCE(${state ? JSON.stringify(state) : null}::jsonb, '{}'::jsonb), clock_timestamp())
      ON CONFLICT (user_id) DO UPDATE SET
        data = CASE WHEN ${Boolean(state)}::boolean THEN EXCLUDED.data ELSE s.data END,
        updated_at = EXCLUDED.updated_at
      WHERE date_trunc('milliseconds', s.updated_at) <= ${base}::timestamptz
      RETURNING updated_at
    ), put AS (
      INSERT INTO mempa.library_items (user_id, id, kind, title, author, url, status, progress_pct, shelf_ids, data, saved_at, updated_at)
      SELECT ${userId}, r.id, r.kind, r.title, r.author, r.url, r.status, r.progress_pct, r.shelf_ids, r.data,
             COALESCE(r.saved_at, guard.updated_at), guard.updated_at
      FROM guard, jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(
        id TEXT, kind TEXT, title TEXT, author TEXT, url TEXT, status TEXT, progress_pct INT, shelf_ids JSONB, data JSONB, saved_at TIMESTAMPTZ)
      ON CONFLICT (user_id, id) DO UPDATE SET
        kind = EXCLUDED.kind, title = EXCLUDED.title, author = EXCLUDED.author, url = EXCLUDED.url,
        status = EXCLUDED.status, progress_pct = EXCLUDED.progress_pct, shelf_ids = EXCLUDED.shelf_ids,
        data = EXCLUDED.data, updated_at = EXCLUDED.updated_at, deleted_at = NULL
    ), gone AS (
      UPDATE mempa.library_items i SET deleted_at = guard.updated_at
      FROM guard
      WHERE i.user_id = ${userId} AND i.deleted_at IS NULL
        AND i.id IN (SELECT jsonb_array_elements_text(${JSON.stringify(gone)}::jsonb))
    )
    SELECT updated_at FROM guard`);
  return saved[0] ? new Date(saved[0].updated_at).toISOString() : null;
}

/** The first visit after this change: the books move out of the old single copy, which stays where it is. */
async function moveOldCopy(sql, userId) {
  let old;
  try {
    [old] = await sql`SELECT snapshot_json FROM mempa.workspace_snapshots WHERE user_id = ${userId}`;
  } catch (err) {
    if (err?.code !== '42P01') throw err;
  }
  if (!Array.isArray(old?.snapshot_json?.books)) return false;
  const { books, ...rest } = old.snapshot_json;
  await saveLibrary(sql, userId, { state: { ...rest, bookOrder: books.map((b) => b.id) }, items: books });
  return true;
}

/**
 * One page of the library, small enough for one reply. `after` is the last id of the page before.
 * `have` is the copy the device already holds: if that is still the newest, no books are sent.
 */
export async function readLibrary(sql, userId, after = '', have = '') {
  const readState = () => withTables(sql, () => sql`SELECT data, updated_at FROM mempa.library_state WHERE user_id = ${userId}`);
  let [state] = await readState();
  if (!state && (await moveOldCopy(sql, userId))) [state] = await readState();
  if (!state) return { found: false };
  if (have && have === iso(state.updated_at)) return { found: true, isSame: true, updatedAt: have };
  const sizes = await sql`
    SELECT id, octet_length(data::text) AS size FROM mempa.library_items
    WHERE user_id = ${userId} AND deleted_at IS NULL AND id COLLATE "C" > ${after}
    ORDER BY id COLLATE "C"`;
  const ids = [];
  let total = after ? 0 : Buffer.byteLength(JSON.stringify(state.data));
  for (const row of sizes) {
    if (ids.length && total + Number(row.size) > PAGE_BYTES) break;
    ids.push(row.id);
    total += Number(row.size);
  }
  const rows = ids.length
    ? await sql`
        SELECT data FROM mempa.library_items
        WHERE user_id = ${userId} AND deleted_at IS NULL AND id IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`
    : [];
  return {
    found: true,
    updatedAt: new Date(state.updated_at).toISOString(),
    ...(after ? {} : { state: state.data }),
    items: rows.map((r) => r.data),
    next: ids.length < sizes.length ? ids[ids.length - 1] : null,
  };
}
