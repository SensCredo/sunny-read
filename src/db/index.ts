import Database from '@tauri-apps/plugin-sql'

let ready: Promise<Database> | null = null

export async function getDb(): Promise<Database> {
  if (!ready) {
    ready = Database.load('sqlite:sunny-read.db').then(async database => {
      await runMigrations(database)
      return database
    }).catch(error => {
      ready = null
      throw error
    })
  }
  return ready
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
      // 旧版统计可能同书同日有多行，保留历史数据，后续通过稳定主键累加。
      if (sql.startsWith('CREATE UNIQUE INDEX') && String(e).includes('UNIQUE constraint failed')) {
        console.warn('Legacy reading statistics have duplicate dates:', e)
      } else if (sql.startsWith('CREATE VIRTUAL TABLE')) {
        console.warn('Full text index unavailable:', e)
      } else {
        throw e
      }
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
  ready = null
}
