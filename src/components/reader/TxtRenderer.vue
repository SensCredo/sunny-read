<template>
  <div class="txt-wrapper" :class="{ paginated: isPaginated }" ref="wrapperRef">
    <template v-if="isPaginated">
      <div class="page-clip" ref="pageClipRef">
        <div ref="contentRef" class="txt-page-content" :style="contentStyle">
          <p v-for="(para, idx) in paragraphs" :key="idx" class="txt-para">{{ para }}</p>
        </div>
      </div>
      <div v-if="!measured" class="measuring-hint">计算页数中...</div>
      <template v-if="measured">
        <div class="click-left" @click="flipPage(-1)" />
        <div class="click-right" @click="flipPage(1)" />
        <div v-if="totalPages > 1" class="page-indicator">{{ pageIndex + 1 }} / {{ totalPages }}</div>
      </template>
    </template>
    <div v-else ref="scrollRef" class="txt-scroll" :style="readerStyle" @scroll="onScroll">
      <div :style="contentStyle">
        <p v-for="(para, idx) in paragraphs" :key="idx" class="txt-para">{{ para }}</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useReaderStore } from '@/stores/readerStore'

const readerStore = useReaderStore()
const wrapperRef = ref<HTMLElement | null>(null)
const pageClipRef = ref<HTMLElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)
const scrollRef = ref<HTMLElement | null>(null)
const pageIndex = ref(0)
const totalPages = ref(0)
const measured = ref(false)

const settings = computed(() => readerStore.settings)
const isPaginated = computed(() => settings.value.readingMode === 'paginated')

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

const readerStyle = computed(() => ({
  background: BG[settings.value.theme] || '#fff',
  color: FG[settings.value.theme] || '#333',
  fontFamily: FF[settings.value.fontFamily] || FF.system,
}))

const contentStyle = computed(() => ({
  fontSize: `${settings.value.fontSize}px`,
  lineHeight: settings.value.lineHeight,
  padding: isPaginated.value
    ? `${settings.value.marginVertical + 36}px ${settings.value.marginHorizontal}px ${settings.value.marginVertical + 20}px ${settings.value.marginHorizontal}px`
    : `${settings.value.marginVertical}px ${settings.value.marginHorizontal}px`,
  ...(isPaginated.value ? {
    columnCount: settings.value.columnCount,
    columnGap: '40px',
    columnFill: 'auto',
    height: '100%',
    boxSizing: 'border-box',
  } : {
    maxWidth: '800px',
    margin: '0 auto',
  }),
}))

const paragraphs = computed(() => {
  if (!readerStore.content) return []
  return readerStore.content.split(/\n\s*\n/).map(p => p.trim()).filter(p => p.length > 0)
})

function onScroll(): void {
  const el = scrollRef.value
  if (!el) return
  const ratio = el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight)
  readerStore.setPosition({ characterOffset: Math.floor(el.scrollTop), percentage: Math.min(1, Math.max(0, ratio)) })
}

// ---- MEASUREMENT ----
function doMeasure() {
  const el = contentRef.value
  const clip = pageClipRef.value
  if (!el || !clip) return
  const clipH = clip.clientHeight
  if (clipH <= 0) return

  el.style.setProperty('column-count', '1', 'important')
  el.style.setProperty('height', 'auto', 'important')
  const totalH = el.scrollHeight
  el.style.removeProperty('column-count')
  el.style.removeProperty('height')

  if (totalH <= 20) return
  totalPages.value = Math.max(1, Math.ceil(totalH / (clipH * settings.value.columnCount)))
  if (pageIndex.value >= totalPages.value) pageIndex.value = totalPages.value - 1
  measured.value = true
  applyPos()
}

function applyPos() {
  const el = contentRef.value
  const clip = pageClipRef.value
  if (!el || !clip) return
  el.style.transform = `translateX(-${pageIndex.value * clip.clientWidth}px)`
}

// ---- FLIP ----
function flipPage(dir: number) {
  if (!measured.value || totalPages.value <= 0) return
  const next = pageIndex.value + dir
  if (next < 0) { readerStore.navigatePrev(); return }
  if (next >= totalPages.value) { readerStore.navigateNext(); return }
  pageIndex.value = next
  applyPos()
}

// ---- WATCHERS ----
watch(() => readerStore.content, () => {
  measured.value = false; totalPages.value = 0; pageIndex.value = 0
  if (isPaginated.value) nextTick(() => requestAnimationFrame(() => requestAnimationFrame(doMeasure)))
})
watch(isPaginated, (v) => {
  if (v) { measured.value = false; totalPages.value = 0; pageIndex.value = 0; nextTick(() => requestAnimationFrame(() => requestAnimationFrame(doMeasure))) }
})
watch(() => settings.value.columnCount, () => {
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
.txt-wrapper { height: 100%; position: relative; background: var(--reader-bg); }
.txt-wrapper.paginated { overflow: hidden; }
.txt-scroll { height: 100%; overflow-y: auto; }
.page-clip { height: 100%; width: 100%; overflow: hidden; position: relative; }
.txt-page-content { width: 100%; }
.txt-para { text-indent: 2em; margin-bottom: 0.5em; }
.click-left, .click-right { position: absolute; top: 0; bottom: 0; width: 50%; z-index: 3; cursor: pointer; }
.click-left { left: 0; } .click-right { right: 0; }
.page-indicator { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); font-size: 12px; color: #888; background: rgba(255,255,255,0.85); padding: 2px 12px; border-radius: 10px; z-index: 4; pointer-events: none; }
.measuring-hint { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); font-size: 12px; color: #999; z-index: 4; pointer-events: none; }
</style>
