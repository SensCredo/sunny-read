import { ref, watch, onUnmounted } from 'vue'

export function useDebounce<T>(source: () => T, delay: number = 300) {
  const debounced = ref<T>(source())
  let timer: ReturnType<typeof setTimeout> | null = null

  const stop = watch(source, (val) => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      debounced.value = val
    }, delay)
  })

  onUnmounted(() => {
    if (timer) clearTimeout(timer)
    stop()
  })

  return debounced
}

export function useDebouncedFn<T extends (...args: unknown[]) => unknown>(fn: T, delay: number = 300) {
  let timer: ReturnType<typeof setTimeout> | null = null

  function call(...args: Parameters<T>): void {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      fn(...args)
      timer = null
    }, delay)
  }

  function cancel(): void {
    if (timer) clearTimeout(timer)
    timer = null
  }

  return { call, cancel }
}
