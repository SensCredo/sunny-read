import { tr } from '@/i18n'
import type { Database } from '@/db'
import type { Book } from '@/types'
import { invoke } from '@tauri-apps/api/core'

export function getAllBooks(db: Database) {
  return db.query<Book[]>('books')
}

export async function getBookById(db: Database, id: string): Promise<Book | null> {
  const rows = await db.query<Book[]>('book', [id])
  return rows[0] ?? null
}

export async function importBook(db: Database, filePath: string): Promise<Book> {
  const id = await invoke<string>('import_book', { filePath })
  const book = await getBookById(db, id)
  if (!book) throw new Error(tr('ui.importError'))
  return book
}

export function updateBook(db: Database, id: string, partial: Partial<Book>) {
  const { title, author, rating, status } = partial
  return db.query('editBook', [title, author, rating, status, id])
}

export function deleteBook(db: Database, id: string) {
  return db.query('deleteBook', [id])
}
