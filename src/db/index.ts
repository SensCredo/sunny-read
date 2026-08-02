import Database from '@tauri-apps/plugin-sql'

let db: Database | null = null
let migrationsRan = false

export async function getDb(): Promise<Database> {
  if (!db) {
    db = await Database.load('sqlite:sunny-read.db')
    if (!migrationsRan) {
      await runMigrations(db)
      migrationsRan = true
    }
  }
  return db
}

export async function initDatabase(): Promise<void> {
  await getDb()
}

async function runMigrations(database: Database): Promise<void> {
  const migrations = await import('./migrations')
  for (const sql of migrations.default) {
    try {
      await database.execute(sql, [])
    } catch (e) {
      console.error('Migration error:', e)
    }
  }
  await ensureBooksFormatConstraint(database)
  console.log('Database migrations completed')
}

// SQLite cannot alter a CHECK constraint in place, so rebuild the books table
// when it still carries the pre-AZW3 constraint. No-op for fresh databases.
async function ensureBooksFormatConstraint(database: Database): Promise<void> {
  try {
    const rows = await database.select<Array<{ sql: string | null }>>(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'books'"
    )
    const sql = rows[0]?.sql ?? ''
    if (!sql.includes('CHECK') || sql.includes("'azw3'")) return

    await database.execute('PRAGMA foreign_keys = OFF', [])
    await database.execute('BEGIN', [])
    await database.execute(
      `CREATE TABLE books_new (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        author TEXT DEFAULT '',
        cover_path TEXT,
        file_path TEXT NOT NULL UNIQUE,
        format TEXT NOT NULL CHECK(format IN ('epub','txt','pdf','mobi','cbz','azw3')),
        file_size INTEGER NOT NULL DEFAULT 0,
        import_date TEXT NOT NULL DEFAULT (datetime('now')),
        last_read TEXT,
        progress REAL NOT NULL DEFAULT 0,
        rating INTEGER DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'unread' CHECK(status IN ('unread','reading','finished','abandoned')),
        description TEXT DEFAULT '',
        publisher TEXT DEFAULT '',
        isbn TEXT DEFAULT '',
        language TEXT DEFAULT '',
        page_count INTEGER DEFAULT 0,
        current_chapter_index INTEGER DEFAULT 0,
        current_cfi TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      []
    )
    await database.execute('INSERT INTO books_new SELECT * FROM books', [])
    await database.execute('DROP TABLE books', [])
    await database.execute('ALTER TABLE books_new RENAME TO books', [])
    await database.execute('COMMIT', [])
    await database.execute('PRAGMA foreign_keys = ON', [])
    console.log('Rebuilt books table with azw3 format support')
  } catch (e) {
    console.error('Failed to upgrade books table:', e)
    try {
      await database.execute('ROLLBACK', [])
    } catch { /* no active transaction */ }
    try {
      await database.execute('PRAGMA foreign_keys = ON', [])
    } catch { /* noop */ }
  }
}

export function closeDb(): void {
  db = null
  migrationsRan = false
}
