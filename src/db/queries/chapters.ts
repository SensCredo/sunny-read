import Database from '@tauri-apps/plugin-sql'
import type { TocEntry, ChapterContent } from '@/types'

const CHAPTER_FIELDS = `
  id, book_id as bookId, title, level, href,
  play_order as playOrder, parent_id as parentId
`

export async function getChaptersByBookId(db: Database, bookId: string): Promise<TocEntry[]> {
  const rows = await db.select<TocEntry[]>(
    `SELECT ${CHAPTER_FIELDS} FROM chapters WHERE book_id = ? ORDER BY play_order`,
    [bookId]
  )
  return rows.map(r => ({ ...r, children: [] as TocEntry[] }))
}

export async function getChapterById(db: Database, id: string): Promise<TocEntry | null> {
  const rows = await db.select<TocEntry[]>(`SELECT ${CHAPTER_FIELDS} FROM chapters WHERE id = ?`, [id])
  return rows[0] ? { ...rows[0], children: [] } : null
}

export async function updateChapterMeta(
  db: Database,
  id: string,
  meta: { title: string; level: number; parentId: string | null }
): Promise<void> {
  await db.execute(
    'UPDATE chapters SET title = ?, level = ?, parent_id = ? WHERE id = ?',
    [meta.title, meta.level, meta.parentId, id]
  )
}

export async function insertChapter(db: Database, chapter: { id: string; bookId: string; title: string; level: number; href: string; playOrder: number; parentId: string | null; content?: string; wordCount?: number }): Promise<void> {
  await db.execute(
    `INSERT OR REPLACE INTO chapters (id, book_id, title, level, href, play_order, parent_id, content, word_count)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [chapter.id, chapter.bookId, chapter.title, chapter.level, chapter.href,
     chapter.playOrder, chapter.parentId, chapter.content || null,
     chapter.wordCount || 0]
  )
}

export async function insertChapters(
  db: Database,
  chapters: Array<{ id: string; bookId: string; title: string; level: number; href: string; playOrder: number; parentId: string | null }>
): Promise<void> {
  for (const ch of chapters) {
    await insertChapter(db, ch)
  }
}

export async function getChapterContent(db: Database, id: string): Promise<ChapterContent | null> {
  const rows = await db.select<(TocEntry & { content: string; word_count: number })[]>(
    'SELECT * FROM chapters WHERE id = ?',
    [id]
  )
  if (!rows[0]) return null
  return {
    chapterId: rows[0].id,
    title: rows[0].title,
    content: rows[0].content || '',
    wordCount: rows[0].word_count || 0,
  }
}
