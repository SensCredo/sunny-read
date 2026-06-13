import Database from '@tauri-apps/plugin-sql'
import type { Bookmark, Highlight } from '@/types'

// Bookmarks
export async function getBookmarksByBookId(db: Database, bookId: string): Promise<Bookmark[]> {
  return db.select<Bookmark[]>('SELECT * FROM bookmarks WHERE book_id = ? ORDER BY created_at DESC', [bookId])
}

export async function getAllBookmarks(db: Database): Promise<Bookmark[]> {
  return db.select<Bookmark[]>('SELECT * FROM bookmarks ORDER BY created_at DESC')
}

export async function insertBookmark(db: Database, bookmark: Bookmark): Promise<void> {
  await db.execute(
    'INSERT INTO bookmarks (id, book_id, chapter_id, position, title, note) VALUES (?, ?, ?, ?, ?, ?)',
    [bookmark.id, bookmark.bookId, bookmark.chapterId, bookmark.position, bookmark.title, bookmark.note]
  )
}

export async function deleteBookmark(db: Database, id: string): Promise<void> {
  await db.execute('DELETE FROM bookmarks WHERE id = ?', [id])
}

// Highlights
export async function getHighlightsByBookId(db: Database, bookId: string): Promise<Highlight[]> {
  return db.select<Highlight[]>(
    'SELECT * FROM highlights WHERE book_id = ? ORDER BY created_at DESC',
    [bookId]
  )
}

export async function getAllHighlights(db: Database): Promise<Highlight[]> {
  return db.select<Highlight[]>('SELECT * FROM highlights ORDER BY created_at DESC')
}

export async function insertHighlight(db: Database, highlight: Highlight): Promise<void> {
  await db.execute(
    `INSERT INTO highlights (id, book_id, chapter_id, start_cfi, end_cfi, text, color, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [highlight.id, highlight.bookId, highlight.chapterId, highlight.startCfi,
     highlight.endCfi, highlight.text, highlight.color, highlight.note]
  )
}

export async function updateHighlight(db: Database, id: string, partial: Partial<Highlight>): Promise<void> {
  const fields = Object.keys(partial).filter(k => !['id', 'bookId'].includes(k))
  if (!fields.length) return
  const sets = fields.map(f => `${f} = ?`).join(', ')
  const values = fields.map(f => (partial as Record<string, unknown>)[f])
  await db.execute(
    `UPDATE highlights SET ${sets}, updated_at = datetime('now') WHERE id = ?`,
    [...values, id]
  )
}

export async function deleteHighlight(db: Database, id: string): Promise<void> {
  await db.execute('DELETE FROM highlights WHERE id = ?', [id])
}
