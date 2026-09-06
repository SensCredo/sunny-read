import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Bookmark } from '@/types'
import { getDb } from '@/db'
import * as notesQueries from '@/db/queries/notes'

export const useBookmarkStore = defineStore('bookmark', () => {
  const bookmarks = ref<Bookmark[]>([])
  const loading = ref(false)

  const bookmarksByBook = computed(() => {
    const map = new Map<string, Bookmark[]>()
    for (const bm of bookmarks.value) {
      const existing = map.get(bm.bookId) || []
      existing.push(bm)
      map.set(bm.bookId, existing)
    }
    return map
  })

  async function loadBookmarks(bookId?: string): Promise<void> {
    loading.value = true
    try {
      const db = await getDb()
      bookmarks.value = bookId
        ? await notesQueries.getBookmarksByBookId(db, bookId)
        : await notesQueries.getAllBookmarks(db)
    } catch (e) {
      console.error('Failed to load bookmarks:', e)
    } finally {
      loading.value = false
    }
  }

  // 同书同章同位置视为重复；created=false 时 bookmark 为已存在的书签
  async function addBookmark(bookmark: Omit<Bookmark, 'id' | 'createdAt'>): Promise<{ created: boolean; bookmark: Bookmark | null }> {
    try {
      const existing = bookmarks.value.find(
        b => b.bookId === bookmark.bookId && b.chapterId === bookmark.chapterId && b.position === bookmark.position
      )
      if (existing) return { created: false, bookmark: existing }

      const db = await getDb()
      const newBookmark: Bookmark = {
        ...bookmark,
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      }
      await notesQueries.insertBookmark(db, newBookmark)
      bookmarks.value.unshift(newBookmark)
      return { created: true, bookmark: newBookmark }
    } catch (e) {
      console.error('Failed to add bookmark:', e)
      return { created: false, bookmark: null }
    }
  }

  async function deleteBookmark(id: string): Promise<void> {
    try {
      const db = await getDb()
      await notesQueries.deleteBookmark(db, id)
      bookmarks.value = bookmarks.value.filter(b => b.id !== id)
    } catch (e) {
      console.error('Failed to delete bookmark:', e)
    }
  }

  async function editBookmark(id: string, partial: Partial<Bookmark>): Promise<void> {
    try {
      const db = await getDb()
      await notesQueries.updateBookmark(db, id, partial)
      const idx = bookmarks.value.findIndex(b => b.id === id)
      if (idx >= 0) {
        bookmarks.value[idx] = { ...bookmarks.value[idx], ...partial }
      }
    } catch (e) {
      console.error('Failed to edit bookmark:', e)
    }
  }

  return {
    bookmarks, loading, bookmarksByBook,
    loadBookmarks, addBookmark, deleteBookmark, editBookmark,
  }
})
