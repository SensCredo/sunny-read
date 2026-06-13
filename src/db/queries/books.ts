import Database from '@tauri-apps/plugin-sql'
import type { Book, BooksFilter, SortOptions } from '@/types'

const BOOK_FIELDS = `
  id, title, author, cover_path as coverPath, file_path as filePath,
  format, file_size as fileSize, import_date as importDate,
  last_read as lastRead, progress, rating, status,
  description, publisher, isbn, language, page_count as pageCount,
  current_chapter_index as currentChapterIndex, current_cfi as currentCfi,
  created_at as createdAt, updated_at as updatedAt
`

const SORT_MAP: Record<string, string> = {
  title: 'title', author: 'author', importDate: 'import_date',
  lastRead: 'last_read', progress: 'progress',
}

export async function getAllBooks(
  db: Database,
  options?: { sort?: SortOptions; filter?: BooksFilter }
): Promise<Book[]> {
  let sql = `SELECT ${BOOK_FIELDS} FROM books WHERE 1=1`
  const params: unknown[] = []

  if (options?.filter?.status) {
    sql += ' AND status = ?'
    params.push(options.filter.status)
  }

  if (options?.sort) {
    const col = SORT_MAP[options.sort.field] || 'last_read'
    sql += ` ORDER BY ${col} ${options.sort.direction}`
  } else {
    sql += ' ORDER BY last_read DESC'
  }

  const rows = await db.select<Book[]>(sql, params)
  return rows
}

export async function getBookById(db: Database, id: string): Promise<Book | null> {
  const rows = await db.select<Book[]>(
    `SELECT ${BOOK_FIELDS} FROM books WHERE id = ?`, [id]
  )
  return rows[0] || null
}

export async function getBookByFilePath(db: Database, filePath: string): Promise<Book | null> {
  const rows = await db.select<Book[]>(
    `SELECT ${BOOK_FIELDS} FROM books WHERE file_path = ?`, [filePath]
  )
  return rows[0] || null
}

export async function insertBook(db: Database, book: Book): Promise<void> {
  await db.execute(
    `INSERT INTO books (id, title, author, cover_path, file_path, format, file_size, import_date,
      description, publisher, isbn, language, page_count, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?, ?, ?, ?, ?)`,
    [book.id, book.title, book.author, book.coverPath, book.filePath, book.format,
     book.fileSize, book.description, book.publisher, book.isbn, book.language, book.pageCount, book.status]
  )
}

export async function updateBook(db: Database, id: string, partial: Partial<Book>): Promise<void> {
  const camelToSnake: Record<string, string> = {
    coverPath: 'cover_path', filePath: 'file_path', fileSize: 'file_size',
    importDate: 'import_date', lastRead: 'last_read', pageCount: 'page_count',
    currentChapterIndex: 'current_chapter_index', currentCfi: 'current_cfi',
  }
  const fields = Object.keys(partial).filter(k => k !== 'id')
  if (!fields.length) return
  const sets = fields.map(f => `${camelToSnake[f] || f} = ?`).join(', ')
  const values = fields.map(f => (partial as Record<string, unknown>)[f])
  await db.execute(
    `UPDATE books SET ${sets}, updated_at = datetime('now') WHERE id = ?`,
    [...values, id]
  )
}

export async function deleteBook(db: Database, id: string): Promise<void> {
  await db.execute('DELETE FROM books WHERE id = ?', [id])
}

export async function searchBooks(db: Database, query: string): Promise<Book[]> {
  const rows = await db.select<Book[]>(
    `SELECT ${BOOK_FIELDS} FROM books WHERE title LIKE ? OR author LIKE ?`,
    [`%${query}%`, `%${query}%`]
  )
  return rows
}
