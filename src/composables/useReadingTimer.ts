import { ref, onUnmounted } from 'vue'

// 计时器以「增量上报」工作：每 30 秒 tick 上报一次自上次上报以来的流逝秒数；
// pause/stop 时把不足一个 tick 的尾段立即上报，窗口失焦切碎的小段也不会丢失。
export function useReadingTimer(onTick: (incrementSeconds: number) => void) {
  const isRunning = ref(false)
  let startTime: number | null = null
  let recordedSeconds = 0
  let interval: ReturnType<typeof setInterval> | null = null

  function flushPending(): void {
    if (startTime == null) return
    const total = Math.floor((Date.now() - startTime) / 1000)
    const pending = total - recordedSeconds
    if (pending > 0) {
      recordedSeconds += pending
      onTick(pending)
    }
  }

  function start(): void {
    if (isRunning.value) return
    startTime = Date.now()
    recordedSeconds = 0
    isRunning.value = true
    interval = setInterval(flushPending, 30000)
  }

  function pause(): void {
    if (!isRunning.value) return
    isRunning.value = false
    flushPending()
    if (interval) {
      clearInterval(interval)
      interval = null
    }
  }

  function stop(): void {
    pause()
    startTime = null
  }

  onUnmounted(() => {
    stop()
  })

  return { isRunning, start, pause, stop }
}
