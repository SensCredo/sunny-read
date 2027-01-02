import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useReaderStore } from '@/stores/readerStore'
import { parseBookmarkPosition } from '@/utils/bookmark'
import { useTextLayer } from './useTextLayer'
import { usePageFlip } from './usePageFlip'
import { onReaderFlip, onFinishReaderFlip } from './readerBus'
import { READER_BG, bookPercentage } from './readerTheme'

// 进度条、书签、重新排版和首次打开均使用 store 中的同一位置。
export function useReaderLayout(scroller: () => Element | null | undefined) {
  const reader = useReaderStore()
  const wrapperRef = ref<HTMLElement | null>(null)
  const pageClipRef = ref<HTMLElement | null>(null)
  const contentRef = ref<HTMLElement | null>(null)
  const pageIndex = ref(0)
  const totalPages = ref(0)
  const measured = computed(() => totalPages.value > 0)
  const isPaginated = computed(() => reader.settings.readingMode === 'paginated')

  function savePosition(frac: number, offset = 0) {
    reader.setPosition({
      characterOffset: offset,
      percentage: bookPercentage(reader.currentChapterIndex, frac, reader.flatToc.length),
      cfi: 'frac:' + frac.toFixed(5),
    })
  }

  function onScroll() {
    const el = scroller()
    if (!el || isPaginated.value) return
    const height = el.scrollHeight - el.clientHeight
    if (height > 0) savePosition(Math.min(1, Math.max(0, el.scrollTop / height)), Math.floor(el.scrollTop))
  }

  const paint = useTextLayer(() => {
    if (isPaginated.value) return contentRef.value
    const el = scroller()
    return el?.ownerDocument === document ? el : el?.ownerDocument.body
  }, rect => {
    const el = contentRef.value
    if (isPaginated.value && el && pageClipRef.value) {
      const width = pageClipRef.value.clientWidth
      const page = Math.floor((rect.left - el.getBoundingClientRect().left) / width)
      pageIndex.value = Math.max(0, Math.min(page, totalPages.value - 1))
      el.style.transform = 'translateX(-' + pageIndex.value * width + 'px)'
      savePosition(pageIndex.value / Math.max(1, totalPages.value - 1))
    } else {
      const scroll = scroller()
      if (!scroll) return
      const top = scroll.ownerDocument === document ? scroll.getBoundingClientRect().top : 0
      scroll.scrollTop += rect.top - top - 80
      onScroll()
    }
  })

  function restoreScroll() {
    const el = scroller()
    if (!el) return
    const frac = parseBookmarkPosition(reader.position.cfi)
    el.scrollTop = frac == null ? reader.position.characterOffset : frac * Math.max(0, el.scrollHeight - el.clientHeight)
    paint()
  }

  function measure() {
    const el = contentRef.value
    const width = pageClipRef.value?.clientWidth
    if (!isPaginated.value || !el || !width) return
    cancel()
    // 栏间距等于左右内边距之和，单栏和双栏的每屏步长均为容器宽度。
    // 直接测量排版后的横向溢出，保留 Vue 绑定的高度、栏数等内联样式。
    totalPages.value = Math.max(1, Math.ceil((el.scrollWidth - 1) / width))
    const frac = parseBookmarkPosition(reader.position.cfi) ?? 0
    pageIndex.value = Math.round(frac * (totalPages.value - 1))
    el.style.transition = 'none'
    el.style.transform = 'translateX(-' + pageIndex.value * width + 'px)'
    paint()
  }

  const { flipTo, flush, cancel, gestureHandlers } = usePageFlip({
    wrapper: () => wrapperRef.value,
    clip: () => pageClipRef.value,
    content: () => contentRef.value,
    mode: () => reader.settings.pageAnimation,
    dual: () => reader.settings.columnCount === 2,
    bg: () => READER_BG[reader.settings.theme] ?? '#fff',
    dark: () => reader.settings.theme === 'dark',
    theme: () => reader.settings.theme,
    setPage: p => { pageIndex.value = p },
    savePos: () => {
      reader.target = null
      savePosition(pageIndex.value / Math.max(1, totalPages.value - 1))
      reader.recordFlip()
    },
    getPage: () => pageIndex.value,
    getTotalPages: () => totalPages.value,
    onBoundaryFlip: dir => dir < 0 ? reader.navigatePrev() : reader.navigateNext(),
  })

  function flipPage(dir: number) {
    if (!isPaginated.value || !measured.value) return
    flush()
    const next = pageIndex.value + dir
    if (next < 0) return reader.navigatePrev()
    if (next >= totalPages.value) return reader.navigateNext()
    flipTo(dir, pageIndex.value, next)
  }

  function restore() {
    if (isPaginated.value) measure()
    else {
      cancel()
      totalPages.value = 0
      restoreScroll()
    }
  }

  let observer: ResizeObserver | undefined
  let offFlip: (() => void) | undefined
  onMounted(() => {
    const unsubscribe = onReaderFlip(flipPage)
    const stopFinishing = onFinishReaderFlip(flush)
    offFlip = () => { unsubscribe(); stopFinishing() }
    observer = new ResizeObserver(restore)
    if (wrapperRef.value) observer.observe(wrapperRef.value)
    restore()
  })
  watch([() => reader.settings, () => reader.seekTick, () => reader.content], restore, { flush: 'post' })
  onUnmounted(() => {
    cancel()
    observer?.disconnect()
    offFlip?.()
  })

  return { wrapperRef, pageClipRef, contentRef, pageIndex, totalPages, measured,
    isPaginated, gestureHandlers, onScroll, restoreScroll, measure }
}
