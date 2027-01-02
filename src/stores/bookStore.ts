import { tr } from '@/i18n'
import { invoke } from '@tauri-apps/api/core'
import { report } from '@/utils/storageNotice'
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Book, SortOptions, BooksFilter } from '@/types'
import { getDb } from '@/db'
import * as bookQueries from '@/db/queries/books'

interface Candidate { path: string; error?: string }
export interface ImportResult extends Candidate { state: 'pending' | 'running' | 'done' | 'failed' | 'cancelled' }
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
      loadError.value = String(e) || tr('ui.db')
    } finally { loading.value = false }
  }

  const importingPaths = new Set<string>()
  async function importBook(filePath: string): Promise<Book | null> {
    if (importingPaths.has(filePath)) {
      lastImportError.value = tr('ui.busy')
      return null
    }
    importingPaths.add(filePath)
    try {
      const db = await getDb()
      const book = await bookQueries.importBook(db, filePath)
      if (!getBookById(book.id)) books.value.unshift(book)
      return book
    } catch (e) {
      const msg = String(e)
      lastImportError.value = msg
      console.error('Import failed:', filePath, msg)
      return null
    } finally { importingPaths.delete(filePath) }
  }

  const results = ref<ImportResult[]>([])
  const summary = ref({ done: 0, failed: 0 })
  const cancelled = ref(false)
  const scanning = ref(false)
  let job = 0

  function cancelImport() {
    if (!importing.value || cancelled.value) return
    cancelled.value = true
    if (scanning.value) void invoke('cancel_import', { job }).catch(() => {})
  }

  async function importBatch(paths: string[], retry = false): Promise<number> {
    if (importing.value || !paths.length) return 0
    importing.value = true
    cancelled.value = false
    scanning.value = true
    job = Math.max(job + 1, Date.now())
    lastImportError.value = ''
    const selected = new Set(paths)
    const previous = retry ? results.value.filter(r => r.state === 'done' || !selected.has(r.path)) : []
    results.value = previous
    summary.value = { done: previous.filter(r => r.state === 'done').length, failed: previous.filter(r => r.state === 'failed').length }
    importProgress.value = { current: 0, total: 0 }
    let count = 0
    try {
      let items: Candidate[]
      try {
        items = await invoke<Candidate[]>('plan_import', { paths, job })
      } catch (e) {
        items = paths.map(path => ({ path, error: String(e) }))
      }
      scanning.value = false
      if (cancelled.value) {
        results.value = [...previous, ...Array.from(selected, path => ({ path, state: 'cancelled' as const }))]
        return 0
      }
      const known = new Set(previous.map(r => r.path))
      const work: ImportResult[] = []
      for (const item of items) {
        if (known.has(item.path)) continue
        known.add(item.path)
        work.push({ ...item, state: item.error ? 'failed' : 'pending' })
      }
      results.value = [...previous, ...work]
      importProgress.value.total = work.length
      for (let i = previous.length; i < results.value.length; i++) {
        const item = results.value[i]
        if (item.error) lastImportError.value = item.error
        else if (cancelled.value) { item.state = 'cancelled'; continue }
        else {
          item.state = 'running'
          if (await importBook(item.path)) {
            item.state = 'done'
            summary.value.done++
            count++
          } else {
            item.error = lastImportError.value
            item.state = 'failed'
          }
        }
        if (item.state === 'failed') summary.value.failed++
        importProgress.value.current++
      }
      return count
    } finally {
      importing.value = false
      scanning.value = false
    }
  }

  function retryImports() {
    return importBatch(results.value.filter(r => r.state === 'failed' || r.state === 'cancelled').map(r => r.path), true)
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
    } catch (e) { report(tr('ui.metadataError'), e, () => updateBookMeta(id, partial)) }
  }

  function setSort(field: SortOptions['field'], direction: SortOptions['direction']): void { currentSort.value = { field, direction } }
  function setFilter(filter: BooksFilter): void { currentFilter.value = filter }
  function setSearchQuery(query: string): void { searchQuery.value = query }

  return { summary, results, scanning, cancelled, cancelImport, retryImports, group, assignments, books, loading, loadError, importing, importProgress, lastImportError, currentFilter, currentSort, searchQuery, filteredBooks, recentBooks, getBookById, loadBooks, importBook, importBatch, deleteBook, updateBookMeta, setSort, setFilter, setSearchQuery }
})
