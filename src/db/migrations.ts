const migrations: string[] = [
  `CREATE TABLE IF NOT EXISTS books (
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

  `CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    color TEXT DEFAULT '#4a90d9',
    icon TEXT DEFAULT 'book',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,

  `CREATE TABLE IF NOT EXISTS book_categories (
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    PRIMARY KEY (book_id, category_id)
  )`,

  `CREATE TABLE IF NOT EXISTS chapters (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    level INTEGER DEFAULT 0,
    href TEXT NOT NULL,
    play_order INTEGER NOT NULL DEFAULT 0,
    parent_id TEXT REFERENCES chapters(id) ON DELETE SET NULL,
    content TEXT,
    word_count INTEGER DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,

  `CREATE TABLE IF NOT EXISTS bookmarks (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    chapter_id TEXT REFERENCES chapters(id) ON DELETE SET NULL,
    position TEXT NOT NULL,
    title TEXT DEFAULT '',
    note TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,

  `CREATE TABLE IF NOT EXISTS highlights (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    chapter_id TEXT REFERENCES chapters(id) ON DELETE SET NULL,
    start_cfi TEXT NOT NULL,
    end_cfi TEXT NOT NULL,
    text TEXT NOT NULL,
    color TEXT DEFAULT '#ffff00',
    note TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,

  `CREATE TABLE IF NOT EXISTS reading_progress (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    chapter_id TEXT REFERENCES chapters(id) ON DELETE SET NULL,
    cfi TEXT,
    character_offset INTEGER DEFAULT 0,
    percentage REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(book_id)
  )`,

  `CREATE TABLE IF NOT EXISTS reading_stats (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    pages_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,

  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,

  `CREATE VIRTUAL TABLE IF NOT EXISTS search_index USING fts5(
    book_id,
    chapter_id,
    content,
    tokenize='unicode61'
  )`,

  // 阅读统计按（书, 日）聚合为一行，UPSERT 依赖该唯一索引
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_reading_stats_book_date ON reading_stats(book_id, date)`,
]

export default migrations
