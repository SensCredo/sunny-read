import { tr } from '@/i18n'
import { report } from '@/utils/storageNotice'
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Highlight } from '@/types'
import { getDb } from '@/db'
import * as notesQueries from '@/db/queries/notes'

export const useNoteStore = defineStore('note', () => {
  const highlights = ref<Highlight[]>([])
  let generation = 0
  const saving = ref(false)
  const loading = ref(false)

  const currentBookHighlights = computed(() => {
    // Set by loadBookHighlights
    return highlights.value
  })

  const highlightsByBook = computed(() => {
    const map = new Map<string, Highlight[]>()
    for (const h of highlights.value) {
      const existing = map.get(h.bookId) || []
      existing.push(h)
      map.set(h.bookId, existing)
    }
    return map
  })

  const highlightsWithNote = computed(() =>
    highlights.value.filter(h => h.note && h.note.trim().length > 0)
  )

  async function loadBookHighlights(bookId: string): Promise<void> {
    const seq = ++generation
    loading.value = true
    try {
      const db = await getDb()
      const rows = await notesQueries.getHighlightsByBookId(db, bookId)
      if (seq === generation) highlights.value = rows
    } catch (e) {
      if (seq === generation) report(tr('ui.notesError'), e, () => loadBookHighlights(bookId))
    } finally {
      if (seq === generation) loading.value = false
    }
  }

  async function loadAllHighlights(): Promise<void> {
    const seq = ++generation
    loading.value = true
    try {
      const db = await getDb()
      const rows = await notesQueries.getAllHighlights(db)
      if (seq === generation) highlights.value = rows
    } catch (e) {
      if (seq === generation) report(tr('ui.notesError'), e, loadAllHighlights)
    } finally {
      if (seq === generation) loading.value = false
    }
  }

  async function addHighlight(highlight: Omit<Highlight, 'id' | 'createdAt' | 'updatedAt'>): Promise<Highlight | null> {
    try {
      const db = await getDb()
      const now = new Date().toISOString()
      const newHighlight: Highlight = {
        ...highlight,
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
      }
      await notesQueries.insertHighlight(db, newHighlight)
      highlights.value.unshift(newHighlight)
      return newHighlight
    } catch (e) {
      console.error('Failed to add highlight:', e)
      return null
    }
  }

  async function updateHighlightNote(id: string, note: string, color?: string): Promise<boolean> {
    if (saving.value) return false
    saving.value = true
    try {
      const db = await getDb()
      const partial: Partial<Highlight> = { note }
      if (color) partial.color = color
      await notesQueries.updateHighlight(db, id, partial)
      const idx = highlights.value.findIndex(h => h.id === id)
      if (idx >= 0) {
        highlights.value[idx] = { ...highlights.value[idx], ...partial, updatedAt: new Date().toISOString() }
      }
      return true
    } catch (e) {
      report(tr('ui.draft'), e)
      return false
    } finally { saving.value = false }
  }

  async function deleteHighlight(id: string): Promise<void> {
    try {
      const db = await getDb()
      await notesQueries.deleteHighlight(db, id)
      highlights.value = highlights.value.filter(h => h.id !== id)
    } catch (e) {
      report(tr('ui.deleteError'), e)
    }
  }

  function exportNotes(bookId?: string, format: 'markdown' | 'txt' | 'json' = 'markdown'): string {
    const items = bookId
      ? highlights.value.filter(h => h.bookId === bookId)
      : highlights.value

    if (format === 'markdown') {
      let md = '# ' + tr('ui.notes') + '\n\n'
      const grouped = new Map<string, Highlight[]>()
      for (const h of items) {
        const key = h.bookId
        const existing = grouped.get(key) || []
        existing.push(h)
        grouped.set(key, existing)
      }
      for (const [, items] of grouped) {
        for (const h of items) {
          md += `> ${h.text}\n\n`
          if (h.note) md += `${h.note}\n\n`
        }
        md += '---\n\n'
      }
      return md
    }

    if (format === 'json') {
      return JSON.stringify(items, null, 2)
    }

    // TXT
    return items.map(h => {
      let txt = `「${h.text}」`
      if (h.note) txt += `\n${tr('ui.annotation')}: ${h.note}`
      return txt
    }).join('\n\n---\n\n')
  }

  return {
    highlights, saving, loading, currentBookHighlights, highlightsByBook, highlightsWithNote,
    loadBookHighlights, loadAllHighlights, addHighlight, updateHighlightNote, deleteHighlight,
    exportNotes,
  }
})
