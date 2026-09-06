import Database from '@tauri-apps/plugin-sql'
import type { Bookmark, Highlight } from '@/types'

// SQLite 返回 snake_case 列名，统一映射为前端 camelCase 字段
function mapBookmarkRow(row: Record<string, unknown>): Bookmark {
  return {
    id: (row.id ?? '') as string,
    bookId: (row.book_id ?? row.bookId ?? '') as string,
    chapterId: (row.chapter_id ?? row.chapterId ?? null) as string | null,
    position: (row.position ?? '') as string,
    title: (row.title ?? '') as string,
    note: (row.note ?? '') as string,
    createdAt: (row.created_at ?? row.createdAt ?? '') as string,
  }
}

// Bookmarks
export async function getBookmarksByBookId(db: Database, bookId: string): Promise<Bookmark[]> {
  const rows = await db.select<Array<Record<string, unknown>>>(
    'SELECT * FROM bookmarks WHERE book_id = ? ORDER BY created_at DESC',
    [bookId]
  )
  return rows.map(mapBookmarkRow)
}

export async function getAllBookmarks(db: Database): Promise<Bookmark[]> {
  const rows = await db.select<Array<Record<string, unknown>>>('SELECT * FROM bookmarks ORDER BY created_at DESC')
  return rows.map(mapBookmarkRow)
}

export async function insertBookmark(db: Database, bookmark: Bookmark): Promise<void> {
  await db.execute(
    'INSERT INTO bookmarks (id, book_id, chapter_id, position, title, note) VALUES (?, ?, ?, ?, ?, ?)',
    [bookmark.id, bookmark.bookId, bookmark.chapterId, bookmark.position, bookmark.title, bookmark.note]
  )
}

// 驼峰字段名与 SQLite 列名不一致的映射
const BOOKMARK_COLUMNS: Record<string, string> = { chapterId: 'chapter_id' }

export async function updateBookmark(db: Database, id: string, partial: Partial<Bookmark>): Promise<void> {
  const fields = Object.keys(partial).filter(k => !['id', 'bookId', 'createdAt'].includes(k))
  if (!fields.length) return
  const sets = fields.map(f => `${BOOKMARK_COLUMNS[f] ?? f} = ?`).join(', ')
  const values = fields.map(f => (partial as Record<string, unknown>)[f])
  await db.execute(`UPDATE bookmarks SET ${sets} WHERE id = ?`, [...values, id])
}

export async function deleteBookmark(db: Database, id: string): Promise<void> {
  await db.execute('DELETE FROM bookmarks WHERE id = ?', [id])
}

// Highlights
function mapHighlightRow(row: Record<string, unknown>): Highlight {
  return {
    id: (row.id ?? '') as string,
    bookId: (row.book_id ?? row.bookId ?? '') as string,
    chapterId: (row.chapter_id ?? row.chapterId ?? null) as string | null,
    startCfi: (row.start_cfi ?? row.startCfi ?? '') as string,
    endCfi: (row.end_cfi ?? row.endCfi ?? '') as string,
    text: (row.text ?? '') as string,
    color: (row.color ?? '#ffff00') as string,
    note: (row.note ?? '') as string,
    createdAt: (row.created_at ?? row.createdAt ?? '') as string,
    updatedAt: (row.updated_at ?? row.updatedAt ?? '') as string,
  }
}

export async function getHighlightsByBookId(db: Database, bookId: string): Promise<Highlight[]> {
  const rows = await db.select<Array<Record<string, unknown>>>(
    'SELECT * FROM highlights WHERE book_id = ? ORDER BY created_at DESC',
    [bookId]
  )
  return rows.map(mapHighlightRow)
}

export async function getAllHighlights(db: Database): Promise<Highlight[]> {
  const rows = await db.select<Array<Record<string, unknown>>>('SELECT * FROM highlights ORDER BY created_at DESC')
  return rows.map(mapHighlightRow)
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
