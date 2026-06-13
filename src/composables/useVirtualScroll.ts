import { ref, computed } from 'vue'

export function useVirtualScroll(itemCount: number, itemHeight: number, containerHeight: number) {
  const scrollTop = ref(0)
  const startIndex = ref(0)

  const visibleCount = computed(() => Math.ceil(containerHeight / itemHeight) + 2)
  const endIndex = computed(() => Math.min(startIndex.value + visibleCount.value, itemCount))
  const totalHeight = computed(() => itemCount * itemHeight)
  const offsetY = computed(() => startIndex.value * itemHeight)

  function onScroll(event: { scrollTop: number }): void {
    scrollTop.value = event.scrollTop
    startIndex.value = Math.max(0, Math.floor(scrollTop.value / itemHeight) - 1)
  }

  function scrollToIndex(index: number): void {
    startIndex.value = Math.max(0, Math.min(index, itemCount - visibleCount.value))
    scrollTop.value = startIndex.value * itemHeight
  }

  return { startIndex, endIndex, visibleCount, totalHeight, offsetY, onScroll, scrollToIndex }
}
