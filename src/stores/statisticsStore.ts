import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { ReadingStat } from '@/types'

export const useStatisticsStore = defineStore('statistics', () => {
  const stats = ref<ReadingStat[]>([])
  const loading = ref(false)

  const totalReadingTime = computed(() =>
    stats.value.reduce((sum, s) => sum + s.durationSeconds, 0)
  )

  const totalPagesRead = computed(() =>
    stats.value.reduce((sum, s) => sum + s.pagesRead, 0)
  )

  const readingDays = computed(() => {
    const days = new Set(stats.value.map(s => s.date))
    return days.size
  })

  const averageReadingSpeed = computed(() => {
    const totalPages = totalPagesRead.value
    const totalHours = totalReadingTime.value / 3600
    return totalHours > 0 ? Math.round(totalPages / totalHours) : 0
  })

  const readingStreak = computed(() => {
    if (!stats.value.length) return 0
    const sortedDates = [...new Set(stats.value.map(s => s.date).sort())]
    let streak = 0
    const today = new Date().toISOString().split('T')[0]
    let checkDate = new Date(today)
    for (let i = sortedDates.length - 1; i >= 0; i--) {
      const expected = checkDate.toISOString().split('T')[0]
      if (sortedDates[i] === expected) {
        streak++
        checkDate.setDate(checkDate.getDate() - 1)
      } else if (sortedDates[i] < expected) {
        break
      }
    }
    return streak
  })

  async function loadStats(): Promise<void> {
    loading.value = true
    try {
      // Phase 7: load from DB
    } finally {
      loading.value = false
    }
  }

  async function recordReadingSession(bookId: string, durationSeconds: number, pagesRead: number): Promise<void> {
    const date = new Date().toISOString().split('T')[0]
    stats.value.push({
      id: crypto.randomUUID(),
      bookId,
      date,
      durationSeconds,
      pagesRead,
    })
  }

  return {
    stats, loading, totalReadingTime, totalPagesRead,
    readingDays, averageReadingSpeed, readingStreak,
    loadStats, recordReadingSession,
  }
})
