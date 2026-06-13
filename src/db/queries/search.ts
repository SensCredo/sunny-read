import Database from '@tauri-apps/plugin-sql'
import type { SearchResult } from '@/types'

export async function searchContent(db: Database, query: string): Promise<SearchResult[]> {
  const rows = await db.select<(SearchResult & { snippet: string })[]>(
    `SELECT book_id, chapter_id, snippet(search_index, '<mark>', '</mark>', '...', 40) as snippet
     FROM search_index WHERE content MATCH ?
     LIMIT 100`,
    [query]
  )
  return rows.map(r => ({ ...r, text: r.snippet, contextBefore: '', contextAfter: '', position: 0 }))
}

export async function indexChapterContent(
  db: Database,
  bookId: string,
  chapterId: string,
  content: string
): Promise<void> {
  // Remove existing entry first
  await db.execute('DELETE FROM search_index WHERE book_id = ? AND chapter_id = ?', [bookId, chapterId])
  // Insert new content
  await db.execute(
    'INSERT INTO search_index (book_id, chapter_id, content) VALUES (?, ?, ?)',
    [bookId, chapterId, content]
  )
}

export async function clearBookIndex(db: Database, bookId: string): Promise<void> {
  await db.execute('DELETE FROM search_index WHERE book_id = ?', [bookId])
}
