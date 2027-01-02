import { tr } from '@/i18n'
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { ReadingStat } from '@/types'
import { getDb } from '@/db'
import { getReadingStats, insertReadingStat } from '@/db/queries/reading'
import { report } from '@/utils/storageNotice'
import { localDateString } from '@/utils/date'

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

  const todaySeconds = computed(() => {
    const key = localDateString()
    return stats.value
      .filter(s => s.date === key)
      .reduce((sum, s) => sum + s.durationSeconds, 0)
  })

  const averageDailySeconds = computed(() => {
    const days = readingDays.value
    return days > 0 ? Math.round(totalReadingTime.value / days) : 0
  })

  // 今天没读不断签，从昨天开始回溯连续天数
  const readingStreak = computed(() => {
    const days = new Set(stats.value.map(s => s.date))
    if (!days.size) return 0
    const cursor = new Date()
    if (!days.has(localDateString(cursor))) cursor.setDate(cursor.getDate() - 1)
    let streak = 0
    while (days.has(localDateString(cursor))) {
      streak++
      cursor.setDate(cursor.getDate() - 1)
    }
    return streak
  })

  async function loadStats(): Promise<void> {
    loading.value = true
    try {
      const db = await getDb()
      stats.value = await getReadingStats(db)
    } catch (e) {
      report(tr('ui.statsError'), e, loadStats)
    } finally {
      loading.value = false
    }
  }

  // 计时尾段和在途 tick 串行提交，成功后才出队，失败可在退出时重试。
  const pending: ReadingStat[] = []
  let writing = Promise.resolve(true)

  function flushSessions(): Promise<boolean> {
    writing = writing.then(async () => {
      while (pending.length) {
        const stat = pending[0]
        try {
          await insertReadingStat(await getDb(), stat)
        } catch (error) {
          console.error('Failed to record reading session:', error)
          return false
        }
        pending.shift()
        const existing = stats.value.find(s => s.bookId === stat.bookId && s.date === stat.date)
        if (existing) {
          existing.durationSeconds += stat.durationSeconds
          existing.pagesRead += stat.pagesRead
        } else {
          stats.value.push(stat)
        }
      }
      return true
    })
    return writing
  }

  function recordReadingSession(bookId: string, durationSeconds: number, pagesRead = 0, date = localDateString()) {
    if (durationSeconds <= 0 && pagesRead <= 0) return writing
    const id = 'daily_' + bookId + '_' + date
    pending.push({ id, bookId, date, durationSeconds, pagesRead })
    return flushSessions()
  }

  return {
    stats, loading, totalReadingTime, totalPagesRead,
    readingDays, todaySeconds, averageDailySeconds, readingStreak,
    loadStats, recordReadingSession, flushSessions,
  }
})
