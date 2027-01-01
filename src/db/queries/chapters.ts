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

// 一次 SQL 写入整本目录。避免逐章 IPC，并允许子章节先于父章节出现。
export async function insertChapters(
  db: Database,
  bookId: string,
  chapters: Array<{ id: string; title: string; level: number; href: string; play_order: number; parent_id: string | null }>
): Promise<void> {
  await db.execute(
    `INSERT INTO chapters (id, book_id, title, level, href, play_order, parent_id)
     SELECT json_extract(value, '$.id'), ?, json_extract(value, '$.title'),
            json_extract(value, '$.level'), json_extract(value, '$.href'),
            json_extract(value, '$.play_order'), json_extract(value, '$.parent_id')
     FROM json_each(?)`,
    [bookId, JSON.stringify(chapters)]
  )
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
