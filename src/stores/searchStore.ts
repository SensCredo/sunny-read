import { tr } from '@/i18n'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { useBookStore } from './bookStore'
import type { SearchResult } from '@/types'

export interface Match { chapterId: string; chapterTitle: string; snippet: string; count: number }
export interface Report { matches: Match[]; skipped: number; truncated: boolean }
export const beginSearch = () => invoke<number>('begin_search')
export const searchBody = (bookId: string, query: string, epoch: number, raw = false) =>
  invoke<Report>('search_book', { bookId, query, epoch, raw })

export const useSearchStore = defineStore('search', () => {
  const results = ref<SearchResult[]>([])
  const searching = ref(false)
  const status = ref('')
  const isOpen = ref(false)
  let seq = 0
  function cancel() {
    if (searching.value) void beginSearch().catch(() => {})
    seq++
    results.value = []
    status.value = ''
    searching.value = false
  }
  async function search(q: string) {
    cancel()
    if (!q) return
    const run = seq
    searching.value = true
    const store = useBookStore()
    try {
      if (!store.books.length) await store.loadBooks()
      if (seq !== run) return
      if (store.loadError) throw new Error(store.loadError)
      const books = store.books.slice()
      const add = (bookId: string, chapterId: string, text: string) => results.value.push({
        bookId, chapterId, text, position: 0, contextBefore: '', contextAfter: '',
      })
      for (const b of books) {
        const label = b.title + ' · ' + (b.author || '')
        if (label.toLowerCase().includes(q.toLowerCase())) add(b.id, '', label)
      }
      const epoch = await beginSearch()
      let missed = 0
      for (const [i, book] of books.entries()) {
        if (seq !== run) return
        status.value = tr('ui.searchProgress') + ' ' + (i + 1) + ' / ' + books.length
        try {
          const report = await searchBody(book.id, q, epoch)
          if (seq !== run) return
          if (report.skipped || report.truncated) missed++
          for (const m of report.matches) {
            add(book.id, m.chapterId, m.chapterTitle + ' · ' + m.snippet)
            if (results.value.length >= 300) { status.value = tr('ui.truncated'); return }
          }
        } catch { missed++ }
      }
      if (seq === run) status.value = missed ? tr('ui.incomplete', [missed]) : ''
    } catch (e) { if (seq === run) status.value = String(e) }
    finally { if (seq === run) searching.value = false }
  }
  function toggleOpen() { isOpen.value = !isOpen.value }
  return { results, status, searching, isOpen, search, cancel, toggleOpen }
})
