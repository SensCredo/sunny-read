import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { SearchResult } from '@/types'

export const useSearchStore = defineStore('search', () => {
  const query = ref('')
  const results = ref<SearchResult[]>([])
  const searching = ref(false)
  const scope = ref<'all' | 'book'>('all')
  const isOpen = ref(false)

  async function search(q: string, searchScope?: 'all' | 'book'): Promise<void> {
    query.value = q
    scope.value = searchScope || 'all'
    searching.value = true
    try {
      // Phase 7: FTS5 search
      results.value = []
    } finally {
      searching.value = false
    }
  }

  function clearSearch(): void {
    query.value = ''
    results.value = []
    isOpen.value = false
  }

  function toggleOpen(): void {
    isOpen.value = !isOpen.value
  }

  return { query, results, searching, scope, isOpen, search, clearSearch, toggleOpen }
})
