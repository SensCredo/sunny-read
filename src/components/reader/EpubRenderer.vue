<template>
  <div class="epub-wrapper" :class="[{ paginated: isPaginated }, `theme-${s.theme}`]" ref="wrapperRef">
    <template v-if="isPaginated">
      <div class="page-clip" ref="pageClipRef">
        <div ref="contentRef" class="epub-page-content" :style="contentStyle" v-html="readerStore.content" />
      </div>
      <div class="page-vignette" />
      <div v-if="s.columnCount === 2" class="book-spine" />
      <div v-if="!measured" class="measuring-hint">计算页数中...</div>
      <template v-if="measured">
        <div
          class="flip-gesture-layer"
          @pointerdown="gestureHandlers.onPointerDown"
          @pointermove="gestureHandlers.onPointerMove"
          @pointerup="gestureHandlers.onPointerUp"
          @pointercancel="gestureHandlers.onPointerCancel"
        />
        <div v-if="totalPages > 1" class="page-indicator">{{ pageIndex + 1 }} / {{ totalPages }}</div>
      </template>
    </template>
    <iframe v-else ref="iframeRef" class="epub-iframe" :srcdoc="iframeHtml" @load="onIframeLoad" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useReaderStore } from '@/stores/readerStore'
import { usePageFlip } from '@/composables/usePageFlip'
import { onReaderFlip } from '@/composables/readerBus'
import { READER_BG as BG, READER_FG as FG, READER_FF as FF, bookPercentage } from '@/composables/readerTheme'

const readerStore = useReaderStore()
const iframeRef = ref<HTMLIFrameElement | null>(null)
const wrapperRef = ref<HTMLElement | null>(null)
const pageClipRef = ref<HTMLElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)
const pageIndex = ref(0)
const totalPages = ref(0)
const measured = ref(false)

const s = computed(() => readerStore.settings)
const isPaginated = computed(() => s.value.readingMode === 'paginated')

const contentStyle = computed(() => {
  const sv = s.value
  return {
    background: BG[sv.theme] ?? '#fff',
    color: FG[sv.theme] ?? '#333',
    fontFamily: FF[sv.fontFamily] ?? FF.system,
    fontSize: `${sv.fontSize}px`,
    lineHeight: sv.lineHeight,
    padding: `${sv.marginVertical + 36}px ${sv.marginHorizontal}px ${sv.marginVertical + 20}px ${sv.marginHorizontal}px`,
    columnCount: sv.columnCount,
    columnGap: '40px',
    columnFill: 'auto' as const,
    height: '100%',
    boxSizing: 'border-box' as const,
  }
})

const iframeHtml = computed(() => {
  const sv = s.value
  const col2 = sv.columnCount === 2 ? 'column-count:2;column-gap:40px;' : ''
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
    *{box-sizing:border-box}
    body{background:${BG[sv.theme]};color:${FG[sv.theme]};font-family:${FF[sv.fontFamily]};font-size:${sv.fontSize}px;line-height:${sv.lineHeight};padding:${sv.marginVertical}px ${sv.marginHorizontal}px;margin:0;${col2}}
    .reader-col{max-width:80%;margin:0 auto;}
    img{max-width:100%;height:auto}
  </style></head><body${sv.columnCount === 2 ? '' : ' class="reader-col"'}>${readerStore.content}</body></html>`
})

// ---- MEASUREMENT ----
function doMeasure() {
  cancel()
  const el = contentRef.value
  const clip = pageClipRef.value
  if (!el || !clip) return
  const clipH = clip.clientHeight
  if (clipH <= 0) return

  // scrollWidth is unreliable for CSS column overflow in Chromium.
  // Instead: collapse to single column, read scrollHeight, then calculate.
  el.style.setProperty('column-count', '1', 'important')
  el.style.setProperty('height', 'auto', 'important')
  const totalH = el.scrollHeight
  el.style.removeProperty('column-count')
  el.style.removeProperty('height')

  if (totalH <= 20) return
  totalPages.value = Math.max(1, Math.ceil(totalH / (clipH * s.value.columnCount)))
  if (pageIndex.value >= totalPages.value) pageIndex.value = totalPages.value - 1
  measured.value = true
  // 首次测页完成后一次性恢复上次阅读的页码
  if (pendingFrac != null) {
    const target = Math.round(pendingFrac * (totalPages.value - 1))
    pageIndex.value = Math.min(totalPages.value - 1, Math.max(0, target))
    pendingFrac = null
  }
  applyPos()
}

function applyPos() {
  const el = contentRef.value
  const clip = pageClipRef.value
  if (!el || !clip) return
  el.style.transition = 'none'
  el.style.transform = `translateX(-${pageIndex.value * clip.clientWidth}px)`
}

function savePct() {
  const frac = totalPages.value > 1 ? Math.min(1, Math.max(0, pageIndex.value / (totalPages.value - 1))) : 0
  readerStore.setPosition({
    characterOffset: 0,
    cfi: `frac:${frac.toFixed(5)}`,
    percentage: bookPercentage(readerStore.currentChapterIndex, frac, readerStore.flatToc.length),
  })
}

// ---- 章节内位置恢复：cfi 字段存 "frac:<0~1>" 的章节内进度 ----
function readSavedFrac(): number | null {
  const cfi = readerStore.position.cfi
  if (cfi && cfi.startsWith('frac:')) {
    const v = parseFloat(cfi.slice(5))
    if (Number.isFinite(v) && v > 0) return Math.min(1, v)
  }
  return null
}

// 进度条 seek 优先于已保存位置；同章 seek 直接应用，跨章 seek 由内容 watch 消费
function takeSeekFrac(): number | null {
  if (readerStore.seekFrac != null) {
    const v = readerStore.seekFrac
    readerStore.seekFrac = null
    return v
  }
  return readSavedFrac()
}

let pendingFrac: number | null = null

// ---- 滚动模式（iframe）：保存并恢复滚动位置 ----
function onIframeLoad(): void {
  const doc = iframeRef.value?.contentDocument
  const scroller = doc?.scrollingElement ?? doc?.documentElement
  if (!doc || !scroller) return
  const frac = readerStore.seekFrac
  if (frac != null) {
    readerStore.seekFrac = null
    scroller.scrollTop = frac * Math.max(1, scroller.scrollHeight - scroller.clientHeight)
  } else {
    const saved = Math.max(0, Math.floor(readerStore.position.characterOffset || 0))
    if (saved > 0) scroller.scrollTop = saved
  }
  // 根滚动元素的 scroll 事件以 Document 为目标，必须挂在 document 上才能收到
  doc.addEventListener('scroll', onIframeScroll, { passive: true })
}

function onIframeScroll(): void {
  const doc = iframeRef.value?.contentDocument
  const scroller = doc?.scrollingElement ?? doc?.documentElement
  if (!scroller) return
  const ratio = Math.min(1, Math.max(0, scroller.scrollTop / Math.max(1, scroller.scrollHeight - scroller.clientHeight)))
  readerStore.setPosition({
    characterOffset: Math.floor(scroller.scrollTop),
    percentage: bookPercentage(readerStore.currentChapterIndex, ratio, readerStore.flatToc.length),
    cfi: `frac:${ratio.toFixed(5)}`,
  })
}

// ---- FLIP ----
const { flipTo, flush, cancel, gestureHandlers } = usePageFlip({
  wrapper: () => wrapperRef.value,
  clip: () => pageClipRef.value,
  content: () => contentRef.value,
  mode: () => s.value.pageAnimation,
  dual: () => s.value.columnCount === 2,
  bg: () => BG[s.value.theme] ?? '#fff',
  dark: () => s.value.theme === 'dark',
  theme: () => s.value.theme,
  setPage: (p) => { pageIndex.value = p },
  savePos: () => savePct(),
  getPage: () => pageIndex.value,
  getTotalPages: () => totalPages.value,
  onBoundaryFlip: (dir) => { if (dir < 0) readerStore.navigatePrev(); else readerStore.navigateNext() },
})

function flipPage(dir: number, yRatio?: number) {
  flush()
  if (!measured.value || totalPages.value <= 0) { return }
  const next = pageIndex.value + dir
  if (next < 0) { readerStore.navigatePrev(); return }
  if (next >= totalPages.value) { readerStore.navigateNext(); return }
  flipTo(dir, pageIndex.value, next, { yRatio })
}

let offFlip: (() => void) | null = null

let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(() => { if (isPaginated.value && measured.value) doMeasure() })
  if (wrapperRef.value) ro.observe(wrapperRef.value)
  offFlip = onReaderFlip((dir) => { if (isPaginated.value) flipPage(dir) })
  // 组件挂载时 content 已就绪（isLoading 结束后才挂载），content 的 watch 不会对
  // 初始值触发，因此首次进入书籍的进度恢复必须在这里做；滚动模式由 iframe 的
  // @load → onIframeLoad 恢复
  pendingFrac = takeSeekFrac()
  if (isPaginated.value) nextTick(() => requestAnimationFrame(() => requestAnimationFrame(doMeasure)))
})
onUnmounted(() => {
  cancel()
  ro?.disconnect()
  offFlip?.()
})
watch(() => readerStore.content, () => {
  cancel()
  measured.value = false; totalPages.value = 0; pageIndex.value = 0
  pendingFrac = takeSeekFrac()
  if (isPaginated.value) nextTick(() => requestAnimationFrame(() => requestAnimationFrame(doMeasure)))
})
watch(isPaginated, (v) => {
  cancel()
  if (v) {
    measured.value = false; totalPages.value = 0; pageIndex.value = 0
    pendingFrac = takeSeekFrac()
    nextTick(() => requestAnimationFrame(() => requestAnimationFrame(doMeasure)))
  } else {
    pendingFrac = null
  }
})
watch(() => s.value.columnCount, () => {
  cancel()
  if (isPaginated.value) { measured.value = false; totalPages.value = 0; pageIndex.value = 0; nextTick(() => requestAnimationFrame(() => requestAnimationFrame(doMeasure))) }
})
// 同章 seek（进度条点击）：内容未变化，直接应用
watch(() => readerStore.seekTick, () => {
  cancel()
  const frac = readerStore.seekFrac
  if (frac == null) return
  readerStore.seekFrac = null
  if (isPaginated.value) {
    if (measured.value) {
      pageIndex.value = Math.min(totalPages.value - 1, Math.max(0, Math.round(frac * (totalPages.value - 1))))
      applyPos()
      savePct()
    } else {
      pendingFrac = frac
    }
  } else {
    const doc = iframeRef.value?.contentDocument
    const scroller = doc?.scrollingElement ?? doc?.documentElement
    if (scroller) {
      scroller.scrollTop = frac * Math.max(1, scroller.scrollHeight - scroller.clientHeight)
    }
  }
})
</script>

<style scoped>
.epub-wrapper { height: 100%; position: relative; background: var(--reader-bg); overflow: auto; }
.epub-wrapper.paginated { overflow: hidden; perspective: 1600px; }
.epub-iframe { width: 100%; height: 100%; border: none; display: block; }
.page-clip { height: 100%; width: 100%; overflow: hidden; position: relative; }
.epub-page-content { width: 100%; will-change: transform; }
.epub-page-content :deep(img) { max-width: 100%; height: auto; }
.epub-page-content :deep(p) { margin: 0 0 0.8em; text-align: justify; }
.epub-page-content :deep(h1),
.epub-page-content :deep(h2),
.epub-page-content :deep(h3) { line-height: 1.4; margin: 1em 0 0.6em; }

/* Soft page-edge shading for paper depth */
.page-vignette {
  position: absolute; inset: 0; z-index: 2; pointer-events: none;
  box-shadow: inset 0 0 36px rgba(0, 0, 0, 0.05);
}
/* Center book spine for dual-column */
.book-spine {
  position: absolute; top: 0; bottom: 0; left: 50%; width: 48px;
  transform: translateX(-50%); z-index: 2; pointer-events: none;
  background: linear-gradient(to right,
    rgba(0,0,0,0) 0%, rgba(0,0,0,0.035) 22%, rgba(0,0,0,0.085) 42%,
    rgba(0,0,0,0.15) 50%, rgba(0,0,0,0.085) 58%, rgba(0,0,0,0.035) 78%, rgba(0,0,0,0) 100%);
}
.theme-sepia .book-spine {
  background: linear-gradient(to right,
    rgba(70,44,18,0) 0%, rgba(70,44,18,0.05) 24%, rgba(70,44,18,0.11) 42%,
    rgba(70,44,18,0.2) 50%, rgba(70,44,18,0.11) 58%, rgba(70,44,18,0.05) 76%, rgba(70,44,18,0) 100%);
}
.theme-sepia .page-vignette { box-shadow: inset 0 0 40px rgba(90,56,22,0.12); }
.theme-eyeCare .book-spine {
  background: linear-gradient(to right,
    rgba(12,40,20,0) 0%, rgba(12,40,20,0.05) 24%, rgba(12,40,20,0.11) 42%,
    rgba(12,40,20,0.2) 50%, rgba(12,40,20,0.11) 58%, rgba(12,40,20,0.05) 76%, rgba(12,40,20,0) 100%);
}
.theme-ink .book-spine {
  background: linear-gradient(to right,
    rgba(0,0,0,0) 0%, rgba(0,0,0,0.04) 30%, rgba(0,0,0,0.1) 48%,
    rgba(0,0,0,0.16) 50%, rgba(0,0,0,0.1) 52%, rgba(0,0,0,0.04) 70%, rgba(0,0,0,0) 100%);
}
/* Dark themes use highlight instead of shadow */
.theme-dark .page-vignette,
.theme-ink .page-vignette { box-shadow: inset 0 0 40px rgba(0, 0, 0, 0.28); }
.theme-dark .book-spine {
  background: linear-gradient(to right,
    rgba(0,0,0,0) 0%, rgba(0,0,0,0.12) 22%, rgba(0,0,0,0.26) 42%,
    rgba(0,0,0,0.42) 50%, rgba(0,0,0,0.26) 58%, rgba(0,0,0,0.12) 78%, rgba(0,0,0,0) 100%);
}

.flip-gesture-layer {
  position: absolute; inset: 0; z-index: 3; cursor: pointer;
  touch-action: pan-y; user-select: none;
}
.page-indicator {
  position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%);
  font-size: 12px; color: var(--reader-text-secondary, #888); opacity: 0.7;
  background: rgba(127,127,127,0.12); backdrop-filter: blur(6px);
  padding: 3px 14px; border-radius: 11px; z-index: 8; pointer-events: none;
  letter-spacing: 0.5px;
}
.measuring-hint { position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%); font-size: 12px; color: #999; z-index: 4; pointer-events: none; }
</style>
