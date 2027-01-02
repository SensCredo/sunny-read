import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { Book } from '@/types'

export function windowRows(count: number, width: number, height: number, top: number, step: number, minWidth: number, gap: number) {
  const columns = minWidth ? Math.max(1, Math.floor((width + gap) / (minWidth + gap))) : 1
  const rows = Math.ceil(count / columns)
  const first = Math.max(0, Math.floor(top / step) - 1)
  const end = Math.min(rows, Math.ceil((top + height) / step) + 1)
  return { columns, start: first * columns, end: Math.min(count, end * columns), offset: first * step, total: Math.max(0, rows * step - gap) }
}

export function useVirtualScroll(books: () => Book[], step: number, gap: number, minWidth = 0) {
  const viewport = ref<HTMLElement>()
  const width = ref(0)
  const height = ref(0)
  const top = ref(0)
  const active = ref(0)
  const frame = computed(() => windowRows(books().length, width.value, height.value, top.value, step, minWidth, gap))
  const visible = computed(() => books().slice(frame.value.start, frame.value.end))
  const tabStop = computed(() => Math.min(frame.value.end - 1, Math.max(active.value, frame.value.start)))
  function measure() {
    const el = viewport.value
    if (!el) return
    width.value = el.clientWidth
    height.value = el.clientHeight
    top.value = el.scrollTop
  }
  let observer: ResizeObserver
  onMounted(() => {
    observer = new ResizeObserver(measure)
    observer.observe(viewport.value!)
    measure()
  })
  onUnmounted(() => observer?.disconnect())
  watch(books, () => {
    active.value = 0
    if (viewport.value) viewport.value.scrollTop = 0
    top.value = 0
  })
  async function move(event: KeyboardEvent, index: number) {
    const el = viewport.value
    const cols = frame.value.columns
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: cols, ArrowUp: -cols, Home: -index, End: books().length - 1 - index }
    if (!el || !Object.hasOwn(steps, event.key)) return
    event.preventDefault()
    const target = Math.min(books().length - 1, Math.max(0, index + steps[event.key]))
    active.value = target
    const y = Math.floor(target / cols) * step
    if (y < el.scrollTop) el.scrollTop = y
    else if (y + step > el.scrollTop + el.clientHeight) el.scrollTop = y + step - el.clientHeight
    measure()
    await nextTick()
    el.querySelector<HTMLElement>('[data-index="' + target + '"]')?.focus({ preventScroll: true })
  }
  return { viewport, frame, visible, measure, move, tabStop, active }
}
