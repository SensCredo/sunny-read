import Database from '@tauri-apps/plugin-sql'
import type { ReadingPosition, ReadingStat } from '@/types'

export async function getProgress(db: Database, bookId: string): Promise<ReadingPosition | null> {
  const rows = await db.select<Array<Record<string, unknown>>>(
    'SELECT book_id, chapter_id, cfi, character_offset, percentage FROM reading_progress WHERE book_id = ?',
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

export async function saveProgress(db: Database, progress: ReadingPosition): Promise<void> {
  // Use a stable ID so INSERT OR REPLACE works correctly
  const id = `progress_${progress.bookId}`
  await db.execute(
    `INSERT OR REPLACE INTO reading_progress (id, book_id, chapter_id, cfi, character_offset, percentage, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
    [id, progress.bookId, progress.chapterId, progress.cfi,
     progress.characterOffset, progress.percentage]
  )
}

export async function getReadingStats(
  db: Database,
  bookId?: string,
  dateRange?: { from: string; to: string }
): Promise<ReadingStat[]> {
  let sql = 'SELECT * FROM reading_stats WHERE 1=1'
  const params: unknown[] = []

  if (bookId) {
    sql += ' AND book_id = ?'
    params.push(bookId)
  }
  if (dateRange) {
    sql += ' AND date BETWEEN ? AND ?'
    params.push(dateRange.from, dateRange.to)
  }

  sql += ' ORDER BY date DESC'
  const rows = await db.select<Array<Record<string, unknown>>>(sql, params)
  return rows.map(row => ({
    id: (row.id ?? '') as string,
    bookId: (row.book_id ?? row.bookId ?? '') as string,
    date: (row.date ?? '') as string,
    durationSeconds: Number(row.duration_seconds ?? row.durationSeconds ?? 0),
    pagesRead: Number(row.pages_read ?? row.pagesRead ?? 0),
  }))
}

// 按（书, 日）UPSERT 累加，重放安全；依赖 idx_reading_stats_book_date 唯一索引
export async function insertReadingStat(db: Database, stat: ReadingStat): Promise<void> {
  await db.execute(
    `INSERT INTO reading_stats (id, book_id, date, duration_seconds, pages_read)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(book_id, date) DO UPDATE SET
       duration_seconds = duration_seconds + excluded.duration_seconds,
       pages_read = pages_read + excluded.pages_read`,
    [stat.id, stat.bookId, stat.date, stat.durationSeconds, stat.pagesRead]
  )
}
