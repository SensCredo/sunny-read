<template>
  <div class="txt-wrapper" :class="[{ paginated: isPaginated }, `theme-${settings.theme}`]" ref="wrapperRef">
    <template v-if="isPaginated">
      <div class="page-clip" ref="pageClipRef">
        <div ref="contentRef" class="txt-page-content" :style="contentStyle">
          <p v-for="(para, idx) in paragraphs" :key="idx" class="txt-para">{{ para }}</p>
        </div>
      </div>
      <div class="page-vignette" />
      <div v-if="settings.columnCount === 2" class="book-spine" />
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
    <div v-else ref="scrollRef" class="txt-scroll" :style="readerStyle" @scroll="onScroll">
      <div :style="contentStyle">
        <p v-for="(para, idx) in paragraphs" :key="idx" class="txt-para">{{ para }}</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useReaderStore } from '@/stores/readerStore'
import { useReaderLayout } from '@/composables/useReaderLayout'
import { READER_BG as BG, READER_FG as FG, READER_FF as FF } from '@/composables/readerTheme'

const readerStore = useReaderStore()
const scrollRef = ref<HTMLElement | null>(null)
const settings = computed(() => readerStore.settings)
const { wrapperRef, pageClipRef, contentRef, pageIndex, totalPages, measured,
  isPaginated, gestureHandlers, onScroll } = useReaderLayout(() => scrollRef.value)

const readerStyle = computed(() => ({
  background: BG[settings.value.theme] || '#fff',
  color: FG[settings.value.theme] || '#333',
  fontFamily: FF[settings.value.fontFamily] || FF.system,
}))

const contentStyle = computed(() => ({
  fontFamily: FF[settings.value.fontFamily] || FF.system,
  color: FG[settings.value.theme],
  background: BG[settings.value.theme],
  fontSize: `${settings.value.fontSize}px`,
  lineHeight: settings.value.lineHeight,
  padding: isPaginated.value
    ? `${settings.value.marginVertical + 36}px ${settings.value.marginHorizontal}px ${settings.value.marginVertical + 20}px ${settings.value.marginHorizontal}px`
    : `${settings.value.marginVertical}px ${settings.value.marginHorizontal}px`,
  ...(isPaginated.value ? {
    columnCount: settings.value.columnCount,
    columnGap: settings.value.marginHorizontal * 2 + 'px',
    columnFill: 'auto' as const,
    height: '100%',
    boxSizing: 'border-box' as const,
  } : {
    maxWidth: '80%',
    margin: '0 auto',
  }),
}))

const paragraphs = computed(() => {
  if (!readerStore.content) return []
  return readerStore.content.split(/\n\s*\n/).map(p => p.trim()).filter(p => p.length > 0)
})
</script>

<style scoped>
.txt-wrapper { height: 100%; position: relative; background: var(--reader-bg); }
.txt-wrapper.paginated { overflow: hidden; perspective: 1600px; }
.txt-scroll { height: 100%; overflow-y: auto; }
.page-clip { height: 100%; width: 100%; overflow: hidden; position: relative; }
.txt-page-content { width: 100%; will-change: transform; }
.txt-para { white-space: pre-wrap; overflow-wrap: anywhere; text-indent: 2em; margin-bottom: 0.5em; text-align: justify; }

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
