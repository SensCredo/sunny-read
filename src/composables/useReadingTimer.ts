import { ref, onUnmounted } from 'vue'

export function useReadingTimer(onTick: (elapsedSeconds: number) => void) {
  const startTime = ref<number | null>(null)
  const elapsedSeconds = ref(0)
  const isRunning = ref(false)
  let interval: ReturnType<typeof setInterval> | null = null

  function start(): void {
    if (isRunning.value) return
    startTime.value = Date.now()
    isRunning.value = true
    interval = setInterval(() => {
      elapsedSeconds.value = Math.floor((Date.now() - startTime.value!) / 1000)
      onTick(elapsedSeconds.value)
    }, 30000) // tick every 30 seconds
  }

  function pause(): void {
    if (!isRunning.value) return
    isRunning.value = false
    if (interval) {
      clearInterval(interval)
      interval = null
    }
  }

  function stop(): number {
    pause()
    const final = startTime.value ? Math.floor((Date.now() - startTime.value) / 1000) : 0
    startTime.value = null
    elapsedSeconds.value = 0
    return final
  }

  onUnmounted(() => {
    stop()
  })

  return { elapsedSeconds, isRunning, start, pause, stop }
}
