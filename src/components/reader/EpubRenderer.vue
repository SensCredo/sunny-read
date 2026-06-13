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
        <div class="click-left" @click="flipPage(-1)" />
        <div class="click-right" @click="flipPage(1)" />
        <div v-if="totalPages > 1" class="page-indicator">{{ pageIndex + 1 }} / {{ totalPages }}</div>
      </template>
    </template>
    <iframe v-else ref="iframeRef" class="epub-iframe" :srcdoc="iframeHtml" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useReaderStore } from '@/stores/readerStore'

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

const BG: Record<string,string> = { light:'#fff', dark:'#1e1e2e', sepia:'#f4ecd8', eyeCare:'#cce8cf', ink:'#fff' }
const FG: Record<string,string> = { light:'#333', dark:'#cdd6f4', sepia:'#5b4636', eyeCare:'#333', ink:'#000' }
const FF: Record<string,string> = {
  system: '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif',
  serif: '"Noto Serif SC","Source Han Serif SC",Georgia,"SimSun",serif',
  'sans-serif': '-apple-system,"PingFang SC",sans-serif',
  mono: '"JetBrains Mono","Fira Code","Source Code Pro",monospace',
  kaiti: '"KaiTi","STKaiti","楷体","AR PL UKai CN",serif',
  songti: '"SimSun","STSong","宋体","NSimSun","AR PL UMing CN",serif',
  heiti: '"SimHei","STHeiti","黑体","Microsoft YaHei",sans-serif',
  yuanti: '"Yuanti SC","STYuanti","圆体","PingFang SC",sans-serif',
}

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
    columnFill: 'auto',
    height: '100%',
    boxSizing: 'border-box',
  }
})

const iframeHtml = computed(() => {
  const sv = s.value
  const col2 = sv.columnCount === 2 ? 'column-count:2;column-gap:40px;' : ''
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
    *{box-sizing:border-box}
    body{background:${BG[sv.theme]};color:${FG[sv.theme]};font-family:${FF[sv.fontFamily]};font-size:${sv.fontSize}px;line-height:${sv.lineHeight};padding:${sv.marginVertical}px ${sv.marginHorizontal}px;margin:0;${col2}}
    img{max-width:100%;height:auto}
  </style></head><body>${readerStore.content}</body></html>`
})

// ---- MEASUREMENT ----
function doMeasure() {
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
  const pct = pageIndex.value / Math.max(1, totalPages.value - 1)
  readerStore.setPosition({ percentage: Math.min(1, (readerStore.currentChapterIndex + pct) / Math.max(1, readerStore.toc.length)) })
}

// ---- FLIP ----
let animating = false
function flipPage(dir: number) {
  if (animating || !measured.value || totalPages.value <= 0) return
  const next = pageIndex.value + dir
  if (next < 0) { readerStore.navigatePrev(); return }
  if (next >= totalPages.value) { readerStore.navigateNext(); return }

  const clip = pageClipRef.value
  const el = contentRef.value
  if (!clip || !el) return
  const mode = s.value.pageAnimation

  const commit = () => {
    pageIndex.value = next
    el.style.transition = 'none'
    el.style.transform = `translateX(-${next * clip.clientWidth}px)`
    savePct()
  }

  if (mode === 'none') { commit(); return }

  if (mode === 'slide') {
    animating = true
    pageIndex.value = next
    el.style.transition = 'transform 0.38s cubic-bezier(0.22,0.61,0.36,1)'
    el.style.transform = `translateX(-${next * clip.clientWidth}px)`
    savePct()
    window.setTimeout(() => { animating = false }, 400)
    return
  }

  // flip: single-leaf page turn hinged at the spine (left edge).
  // One page folds away/in while the other stays put underneath.
  animating = true
  const wrap = wrapperRef.value
  if (!wrap) { commit(); animating = false; return }
  const w = clip.clientWidth
  const dur = 480
  const bg = BG[s.value.theme] ?? '#fff'
  const isDual = s.value.columnCount === 2

  const makeLeaf = (pageToShow: number): HTMLElement => {
    const leaf = document.createElement('div')
    if (isDual) {
      // Right half only — hinge at center spine
      leaf.style.cssText = `position:absolute;left:50%;top:0;right:0;bottom:0;z-index:5;`
        + `transform-origin:left center;backface-visibility:hidden;overflow:hidden;will-change:transform;`
        + `box-shadow:-4px 0 20px rgba(0,0,0,0.18);background:${bg};`
    } else {
      leaf.style.cssText = `position:absolute;inset:0;z-index:5;transform-origin:left center;`
        + `backface-visibility:hidden;overflow:hidden;will-change:transform;`
        + `box-shadow:2px 0 18px rgba(0,0,0,0.16);background:${bg};`
    }
    const clone = el.cloneNode(true) as HTMLElement
    clone.style.transition = 'none'
    if (isDual) {
      // Shift the clone so the right column of pageToShow aligns with leaf's left edge
      clone.style.position = 'absolute'
      clone.style.width = `${w}px`
      clone.style.transform = `translateX(-${pageToShow * w + w / 2}px)`
    } else {
      clone.style.transform = `translateX(-${pageToShow * w}px)`
    }
    leaf.appendChild(clone)
    const shade = document.createElement('div')
    shade.style.cssText = `position:absolute;inset:0;pointer-events:none;opacity:0;`
      + `background:linear-gradient(to right,rgba(0,0,0,0) 45%,rgba(0,0,0,0.32) 100%);`
    leaf.appendChild(shade)
    return leaf
  }

  if (dir > 0) {
    // forward: outgoing page folds away to the left, revealing next underneath
    const leaf = makeLeaf(pageIndex.value)
    leaf.style.transform = 'rotateY(0deg)'
    wrap.appendChild(leaf)
    commit()
    const shade = leaf.lastElementChild as HTMLElement
    requestAnimationFrame(() => {
      leaf.style.transition = `transform ${dur}ms cubic-bezier(0.42,0,0.78,0.5)`
      leaf.style.transform = 'rotateY(-92deg)'
      shade.style.transition = `opacity ${dur}ms ease-in`
      shade.style.opacity = '0.5'
    })
    window.setTimeout(() => { leaf.remove(); animating = false }, dur + 40)
  } else {
    // backward: incoming (prev) page unfolds from the left onto the pane
    const leaf = makeLeaf(next)
    leaf.style.transform = 'rotateY(-92deg)'
    const shade = leaf.lastElementChild as HTMLElement
    shade.style.opacity = '0.5'
    wrap.appendChild(leaf)
    requestAnimationFrame(() => {
      leaf.style.transition = `transform ${dur}ms cubic-bezier(0.22,0.5,0.58,1)`
      leaf.style.transform = 'rotateY(0deg)'
      shade.style.transition = `opacity ${dur}ms ease-out`
      shade.style.opacity = '0'
    })
    window.setTimeout(() => { commit(); leaf.remove(); animating = false }, dur + 40)
  }
}

// ---- WATCHERS ----
watch(() => readerStore.content, () => {
  measured.value = false; totalPages.value = 0; pageIndex.value = 0
  if (isPaginated.value) nextTick(() => requestAnimationFrame(() => requestAnimationFrame(doMeasure)))
})
watch(isPaginated, (v) => {
  if (v) { measured.value = false; totalPages.value = 0; pageIndex.value = 0; nextTick(() => requestAnimationFrame(() => requestAnimationFrame(doMeasure))) }
})
watch(() => s.value.columnCount, () => {
  if (isPaginated.value) { measured.value = false; totalPages.value = 0; pageIndex.value = 0; nextTick(() => requestAnimationFrame(() => requestAnimationFrame(doMeasure))) }
})

let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(() => { if (isPaginated.value && measured.value) doMeasure() })
  if (wrapperRef.value) ro.observe(wrapperRef.value)
  if (isPaginated.value) nextTick(() => requestAnimationFrame(() => requestAnimationFrame(doMeasure)))
})
onUnmounted(() => { ro?.disconnect() })
</script>

<style scoped>
.epub-wrapper { height: 100%; position: relative; background: var(--reader-bg); overflow: auto; }
.epub-wrapper.paginated { overflow: hidden; perspective: 2000px; }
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
  position: absolute; top: 0; bottom: 0; left: 50%; width: 40px;
  transform: translateX(-50%); z-index: 2; pointer-events: none;
  background: linear-gradient(to right,
    rgba(0,0,0,0) 0%, rgba(0,0,0,0.06) 38%, rgba(0,0,0,0.12) 50%,
    rgba(0,0,0,0.06) 62%, rgba(0,0,0,0) 100%);
}
/* Dark themes use highlight instead of shadow */
.theme-dark .page-vignette,
.theme-ink .page-vignette { box-shadow: inset 0 0 40px rgba(0, 0, 0, 0.28); }
.theme-dark .book-spine {
  background: linear-gradient(to right,
    rgba(0,0,0,0) 0%, rgba(0,0,0,0.22) 38%, rgba(0,0,0,0.4) 50%,
    rgba(0,0,0,0.22) 62%, rgba(0,0,0,0) 100%);
}

.click-left, .click-right { position: absolute; top: 0; bottom: 0; width: 50%; z-index: 3; cursor: pointer; }
.click-left { left: 0; } .click-right { right: 0; }
.page-indicator {
  position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%);
  font-size: 12px; color: var(--reader-fg, #888); opacity: 0.7;
  background: rgba(127,127,127,0.12); backdrop-filter: blur(6px);
  padding: 3px 14px; border-radius: 11px; z-index: 4; pointer-events: none;
  letter-spacing: 0.5px;
}
.measuring-hint { position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%); font-size: 12px; color: #999; z-index: 4; pointer-events: none; }
</style>
