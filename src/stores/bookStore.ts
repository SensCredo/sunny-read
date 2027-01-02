import { report } from '@/utils/storageNotice'
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Book, SortOptions, BooksFilter } from '@/types'
import { getDb } from '@/db'
import * as bookQueries from '@/db/queries/books'

export const useBookStore = defineStore('book', () => {
  const books = ref<Book[]>([])
  const loading = ref(false)
  const loadError = ref('')
  const importing = ref(false)
  const importProgress = ref({ current: 0, total: 0 })
  const currentFilter = ref<BooksFilter>({})
  const currentSort = ref<SortOptions>({ field: 'lastRead', direction: 'desc' })
  const searchQuery = ref('')
  const lastImportError = ref('')

  const group = ref('')
  const assignments = ref<{ bookId: string; categoryId: string }[]>([])
  const filteredBooks = computed(() => {
    let result = [...books.value]
    if (group.value) {
      const selected = new Set(assignments.value.filter(a => a.categoryId === group.value).map(a => a.bookId))
      result = result.filter(b => selected.has(b.id))
    }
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
    loadError.value = ''
    try {
      const db = await getDb()
      // 书库、笔记、统计共用完整集合，筛选只作用于 filteredBooks。
      books.value = await bookQueries.getAllBooks(db)
    } catch (e) {
      loadError.value = String(e) || '无法连接本地数据库'
    } finally { loading.value = false }
  }

  const importingPaths = new Set<string>()
  async function importBook(filePath: string): Promise<Book | null> {
    if (importingPaths.has(filePath)) {
      lastImportError.value = '此文件正在导入'
      return null
    }
    importingPaths.add(filePath)
    try {
      const db = await getDb()
      const book = await bookQueries.importBook(db, filePath)
      books.value.unshift(book)
      return book
    } catch (e) {
      const msg = String(e)
      lastImportError.value = msg
      console.error('Import failed:', filePath, msg)
      return null
    } finally { importingPaths.delete(filePath) }
  }

  async function importBatch(paths: string[]): Promise<number> {
    lastImportError.value = ''
    importing.value = true; importProgress.value = { current: 0, total: paths.length }
    let count = 0
    for (const path of paths) { if (await importBook(path)) count++; importProgress.value.current++ }
    importing.value = false; return count
  }

  async function deleteBook(id: string): Promise<void> {
    const db = await getDb()
    await bookQueries.deleteBook(db, id)
    books.value = books.value.filter(b => b.id !== id)
  }

  async function updateBookMeta(id: string, partial: Partial<Book>): Promise<void> {
    try {
      const db = await getDb(); await bookQueries.updateBook(db, id, partial)
      const idx = books.value.findIndex(b => b.id === id)
      if (idx >= 0) books.value[idx] = { ...books.value[idx], ...partial }
    } catch (e) { report('书籍信息保存失败', e, () => updateBookMeta(id, partial)) }
  }

  function setSort(field: SortOptions['field'], direction: SortOptions['direction']): void { currentSort.value = { field, direction } }
  function setFilter(filter: BooksFilter): void { currentFilter.value = filter }
  function setSearchQuery(query: string): void { searchQuery.value = query }

  return { group, assignments, books, loading, loadError, importing, importProgress, lastImportError, currentFilter, currentSort, searchQuery, filteredBooks, recentBooks, getBookById, loadBooks, importBook, importBatch, deleteBook, updateBookMeta, setSort, setFilter, setSearchQuery }
})
