import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import type { Book, SortOptions, BooksFilter } from '@/types'
import { getDb } from '@/db'
import * as bookQueries from '@/db/queries/books'
import * as chapterQueries from '@/db/queries/chapters'

// Rust returns snake_case, we map to camelCase
interface RustBookMeta {
  title: string; author: string; cover_path: string | null; format: string;
  file_size: number; description: string; publisher: string; isbn: string;
  language: string; page_count: number;
  chapters: Array<{ id: string; title: string; level: number; href: string; play_order: number; parent_id: string | null }>;
}

export const useBookStore = defineStore('book', () => {
  const books = ref<Book[]>([])
  const loading = ref(false)
  const importing = ref(false)
  const importProgress = ref({ current: 0, total: 0 })
  const currentFilter = ref<BooksFilter>({})
  const currentSort = ref<SortOptions>({ field: 'lastRead', direction: 'desc' })
  const searchQuery = ref('')
  const lastImportError = ref('')

  const filteredBooks = computed(() => {
    let result = [...books.value]
    if (searchQuery.value) {
      const q = searchQuery.value.toLowerCase()
      result = result.filter(
        b => b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q)
      )
    }
    if (currentFilter.value.status) {
      result = result.filter(b => b.status === currentFilter.value.status)
    }
    result.sort((a, b) => {
      const dir = currentSort.value.direction === 'asc' ? 1 : -1
      switch (currentSort.value.field) {
        case 'title': return dir * a.title.localeCompare(b.title)
        case 'author': return dir * a.author.localeCompare(b.author)
        case 'importDate': return dir * (new Date(a.importDate).getTime() - new Date(b.importDate).getTime())
        case 'lastRead': return dir * (new Date(a.lastRead || 0).getTime() - new Date(b.lastRead || 0).getTime())
        case 'progress': return dir * (a.progress - b.progress)
        default: return 0
      }
    })
    return result
  })

  const recentBooks = computed(() =>
    [...books.value].filter(b => b.lastRead)
      .sort((a, b) => new Date(b.lastRead!).getTime() - new Date(a.lastRead!).getTime())
      .slice(0, 10)
  )

  function getBookById(id: string): Book | undefined { return books.value.find(b => b.id === id) }

  async function loadBooks(): Promise<void> {
    loading.value = true
    try {
      const db = await getDb()
      books.value = await bookQueries.getAllBooks(db, { sort: currentSort.value, filter: currentFilter.value })
    } catch (e) { console.error('Failed to load books:', e) }
    finally { loading.value = false }
  }

  async function importBook(filePath: string): Promise<Book | null> {
    try {
      const meta = await invoke<RustBookMeta>('parse_book', { filePath })
      const db = await getDb()
      const bookId = crypto.randomUUID()

      const book: Book = {
        id: bookId, title: meta.title, author: meta.author,
        coverPath: null, filePath, format: meta.format as Book['format'],
        fileSize: meta.file_size, importDate: new Date().toISOString(),
        lastRead: null, progress: 0, rating: 0, status: 'unread',
        description: meta.description, publisher: meta.publisher,
        isbn: meta.isbn, language: meta.language, pageCount: meta.page_count,
        currentChapterIndex: 0, currentCfi: null,
      }

      await bookQueries.insertBook(db, book)

      // Extract cover as base64 for EPUB/AZW3 files
      if (meta.format === 'epub' || meta.format === 'azw3') {
        try {
          const coverDataUrl = await invoke<string>('extract_cover', { filePath })
          if (coverDataUrl) {
            book.coverPath = coverDataUrl
            await bookQueries.updateBook(db, bookId, { coverPath: coverDataUrl })
          }
        } catch { /* best-effort */ }
      }

      // Insert chapters
      if (meta.chapters?.length) {
        for (const ch of meta.chapters) {
          await chapterQueries.insertChapter(db, {
            id: ch.id, bookId, title: ch.title, level: ch.level,
            href: ch.href, playOrder: ch.play_order, parentId: ch.parent_id, children: [],
          })
        }
      }

      books.value.unshift(book)
      return book
    } catch (e) {
      const msg = String(e)
      lastImportError.value = msg
      console.error('Import failed:', filePath, msg)
      return null
    }
  }

  async function importBatch(paths: string[]): Promise<number> {
    importing.value = true; importProgress.value = { current: 0, total: paths.length }
    let count = 0
    for (const path of paths) { if (await importBook(path)) count++; importProgress.value.current++ }
    importing.value = false; return count
  }

  async function deleteBook(id: string): Promise<void> {
    try { const db = await getDb(); await bookQueries.deleteBook(db, id); books.value = books.value.filter(b => b.id !== id) }
    catch (e) { console.error('Failed to delete book:', e) }
  }

  async function updateBookMeta(id: string, partial: Partial<Book>): Promise<void> {
    try {
      const db = await getDb(); await bookQueries.updateBook(db, id, partial)
      const idx = books.value.findIndex(b => b.id === id)
      if (idx >= 0) books.value[idx] = { ...books.value[idx], ...partial }
    } catch (e) { console.error('Failed to update book:', e) }
  }

  function setSort(field: SortOptions['field'], direction: SortOptions['direction']): void { currentSort.value = { field, direction } }
  function setFilter(filter: BooksFilter): void { currentFilter.value = filter }
  function setSearchQuery(query: string): void { searchQuery.value = query }

  return { books, loading, importing, importProgress, lastImportError, currentFilter, currentSort, searchQuery, filteredBooks, recentBooks, getBookById, loadBooks, importBook, importBatch, deleteBook, updateBookMeta, setSort, setFilter, setSearchQuery }
})
