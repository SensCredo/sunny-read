import type { Database } from '@/db'
import type { TocEntry } from '@/types'

export async function getChaptersByBookId(db: Database, bookId: string): Promise<TocEntry[]> {
  const rows = await db.query<TocEntry[]>('chapters', [bookId])
  return rows.map(row => ({ ...row, children: [] }))
}

export function updateChapterMeta(db: Database, id: string, meta: Pick<TocEntry, 'title' | 'level' | 'parentId'>) {
  return db.query('editChapter', [meta.title, meta.level, meta.parentId, id])
}
