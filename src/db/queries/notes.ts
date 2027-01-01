import type { Database } from '@/db'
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
  const rows = await db.query<Array<Record<string, unknown>>>(
    'bookmarks',
    [bookId]
  )
  return rows.map(mapBookmarkRow)
}

export async function getAllBookmarks(db: Database): Promise<Bookmark[]> {
  const rows = await db.query<Array<Record<string, unknown>>>('bookmarks', [null])
  return rows.map(mapBookmarkRow)
}

export async function insertBookmark(db: Database, bookmark: Bookmark): Promise<void> {
  await db.query(
    'addBookmark',
    [bookmark.id, bookmark.bookId, bookmark.chapterId, bookmark.position, bookmark.title, bookmark.note]
  )
}

export async function updateBookmark(db: Database, id: string, partial: Partial<Bookmark>): Promise<void> {
  await db.query('editBookmark', [partial.title, partial.note, id])
}

export async function deleteBookmark(db: Database, id: string): Promise<void> {
  await db.query('deleteBookmark', [id])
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
  const rows = await db.query<Array<Record<string, unknown>>>(
    'highlights',
    [bookId]
  )
  return rows.map(mapHighlightRow)
}

export async function getAllHighlights(db: Database): Promise<Highlight[]> {
  const rows = await db.query<Array<Record<string, unknown>>>('highlights', [null])
  return rows.map(mapHighlightRow)
}

export async function insertHighlight(db: Database, highlight: Highlight): Promise<void> {
  await db.query(
    'addHighlight',
    [highlight.id, highlight.bookId, highlight.chapterId, highlight.startCfi,
     highlight.endCfi, highlight.text, highlight.color, highlight.note]
  )
}

export async function updateHighlight(db: Database, id: string, partial: Partial<Highlight>): Promise<void> {
  await db.query('editHighlight', [partial.note, partial.color, id])
}

export async function deleteHighlight(db: Database, id: string): Promise<void> {
  await db.query('deleteHighlight', [id])
}
