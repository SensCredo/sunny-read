import { ref, onMounted, onUnmounted } from 'vue'

// 无操作检测：窗口输入（mousemove/mousedown/keydown/wheel/touchstart）或外部
// 调用 notifyActivity()（如阅读器内滚动、翻页）都会重置计时；超时判定为挂机。
export function useIdleDetection(timeoutMs = 3 * 60 * 1000) {
  const isIdle = ref(false)
  let timer: ReturnType<typeof setTimeout> | null = null
  let lastPing = 0

  function notifyActivity(): void {
    const now = Date.now()
    if (now - lastPing < 1000) return // 高频事件节流
    lastPing = now
    if (isIdle.value) isIdle.value = false
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => { isIdle.value = true }, timeoutMs)
  }

  const events = ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart', 'reader-activity'] as const

  onMounted(() => {
    for (const e of events) window.addEventListener(e, notifyActivity, { passive: true })
    timer = setTimeout(() => { isIdle.value = true }, timeoutMs)
  })

  onUnmounted(() => {
    for (const e of events) window.removeEventListener(e, notifyActivity)
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  })

  return { isIdle, notifyActivity }
}
