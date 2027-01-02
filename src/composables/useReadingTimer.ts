import { ref, onUnmounted } from 'vue'
import { localDateString } from '@/utils/date'

export function splitActiveTime(from: number, to: number, add: (date: string, ms: number) => void) {
  if (to <= from || to - from > 45000) return
  while (from < to) {
    const d = new Date(from)
    const end = Math.min(to, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime())
    add(localDateString(d), end - from)
    from = end
  }
}

export function useReadingTimer(onTick: (seconds: number, date: string) => void) {
  const isRunning = ref(false)
  let cursor = 0
  let interval: ReturnType<typeof setInterval> | undefined
  const pending = new Map<string, number>()
  function flush() {
    const now = Date.now()
    splitActiveTime(cursor, now, (date, ms) => {
      const total = (pending.get(date) ?? 0) + ms
      pending.set(date, total % 1000)
      if (total >= 1000) onTick(Math.floor(total / 1000), date)
    })
    cursor = now
  }
  function start() {
    if (isRunning.value) return
    cursor = Date.now()
    isRunning.value = true
    interval = setInterval(flush, 30000)
  }
  function pause() {
    if (!isRunning.value) return
    clearInterval(interval)
    isRunning.value = false
    flush()
  }
  function stop() { pause(); pending.clear() }
  onUnmounted(stop)
  return { isRunning, start, pause, stop }
}
