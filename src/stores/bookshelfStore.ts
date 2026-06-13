import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { ViewMode, SortField, SortDirection } from '@/types'

export const useBookshelfStore = defineStore('bookshelf', () => {
  const viewMode = ref<ViewMode>('grid')
  const sortField = ref<SortField>('lastRead')
  const sortDirection = ref<SortDirection>('desc')
  const selectedCategoryId = ref<string | null>(null)
  const gridColumns = ref(4)

  function setViewMode(mode: ViewMode): void {
    viewMode.value = mode
  }

  function setSort(field: SortField, direction: SortDirection): void {
    sortField.value = field
    sortDirection.value = direction
  }

  function setSelectedCategory(categoryId: string | null): void {
    selectedCategoryId.value = categoryId
  }

  return {
    viewMode, sortField, sortDirection, selectedCategoryId, gridColumns,
    setViewMode, setSort, setSelectedCategory,
  }
})
