import type { Database } from '@/db'
import { invoke } from '@tauri-apps/api/core'
import type { ReadingPosition, ReadingStat } from '@/types'

export async function getProgress(db: Database, bookId: string): Promise<ReadingPosition | null> {
  const rows = await db.query<Array<Record<string, unknown>>>(
    'progress',
    [bookId]
  )
  const row = rows[0] as Record<string, unknown> | undefined
  if (!row) return null
  // Map snake_case columns to camelCase
  return {
    bookId: (row.book_id ?? row.bookId ?? '') as string,
    chapterId: (row.chapter_id ?? row.chapterId ?? null) as string | null,
    cfi: (row.cfi ?? null) as string | null,
    characterOffset: Number(row.character_offset ?? row.characterOffset ?? 0),
    percentage: Number(row.percentage ?? 0),
  }
}

export function saveProgress(progress: ReadingPosition, chapterIndex: number) {
  return invoke<void>('save_progress', { position: progress, chapterIndex })
}

export async function getReadingStats(db: Database): Promise<ReadingStat[]> {
  const rows = await db.query<Array<Record<string, unknown>>>('stats')
  return rows.map(row => ({
    id: (row.id ?? '') as string,
    bookId: (row.book_id ?? row.bookId ?? '') as string,
    date: (row.date ?? '') as string,
    durationSeconds: Number(row.duration_seconds ?? row.durationSeconds ?? 0),
    pagesRead: Number(row.pages_read ?? row.pagesRead ?? 0),
  }))
}

// 新库按书和日期唯一，旧库可能没有该索引，使用同一天稳定的主键兼容两种情况。
export async function insertReadingStat(db: Database, stat: ReadingStat): Promise<void> {
  await db.query('addTime',
    [stat.id, stat.bookId, stat.date, stat.durationSeconds, stat.pagesRead]
  )
}
