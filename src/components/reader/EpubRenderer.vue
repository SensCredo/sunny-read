<template>
  <div
    ref="wrapperRef"
    class="epub-wrapper"
    :class="[{ paginated: isPaginated }, `theme-${s.theme}`]"
  >
    <template v-if="isPaginated">
      <div
        ref="pageClipRef"
        class="page-clip"
        @pointerdown="gestureHandlers.onPointerDown"
        @pointermove="gestureHandlers.onPointerMove"
        @pointerup="gestureHandlers.onPointerUp"
        @pointercancel="gestureHandlers.onPointerCancel"
      >
        <!-- safeContent 只使用 sanitizeBookHtml 的输出，覆盖测试见 render.test.ts。 -->
        <!-- eslint-disable vue/no-v-html -->
        <div
          ref="contentRef"
          class="epub-page-content"
          :style="contentStyle"
          @load.capture="measure"
          v-html="safeContent"
        />
        <!-- eslint-enable vue/no-v-html -->
      </div>
      <div class="page-vignette" />
      <div
        v-if="s.columnCount === 2"
        class="book-spine"
      />
      <div
        v-if="!measured"
        class="measuring-hint"
      >
        {{ tr('ui.calculating') }}
      </div>
      <template v-if="measured">
        <div
          v-if="totalPages > 1"
          class="page-indicator"
        >
          {{ pageIndex + 1 }} / {{ totalPages }}
        </div>
      </template>
    </template>
    <iframe
      v-else
      ref="iframeRef"
      sandbox="allow-same-origin"
      :title="tr('ui.body')"
      class="epub-iframe"
      :srcdoc="iframeHtml"
      @load="onIframeLoad"
    />
  </div>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { ref, computed } from 'vue'
import { sanitizeBookHtml } from '@/utils/bookHtml'
import { useReaderStore } from '@/stores/readerStore'
import { useReaderLayout } from '@/composables/useReaderLayout'
import { READER_BG as BG, READER_FG as FG, READER_FF as FF } from '@/composables/readerTheme'

const readerStore = useReaderStore()
const safeContent = computed(() => sanitizeBookHtml(readerStore.content, readerStore.images))
const iframeRef = ref<HTMLIFrameElement | null>(null)
const s = computed(() => readerStore.settings)
const scroller = () => iframeRef.value?.contentDocument?.scrollingElement
const { wrapperRef, pageClipRef, contentRef, pageIndex, totalPages, measured,
  isPaginated, gestureHandlers, onScroll, restoreScroll, measure } = useReaderLayout(scroller)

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
    columnGap: sv.marginHorizontal * 2 + 'px',
    columnFill: 'auto' as const,
    height: '100%',
    boxSizing: 'border-box' as const,
  }
})

const iframeHtml = computed(() => {
  const sv = s.value
  const col2 = sv.columnCount === 2 ? 'column-count:2;column-gap:40px;' : ''
  return `<!DOCTYPE html><html><head><meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
  <style>
    *{box-sizing:border-box}
    body{background:${BG[sv.theme]};color:${FG[sv.theme]};font-family:${FF[sv.fontFamily]};font-size:${sv.fontSize}px;line-height:${sv.lineHeight};padding:${sv.marginVertical}px ${sv.marginHorizontal}px;margin:0;${col2}}
    .reader-col{max-width:80%;margin:0 auto;}
    img{max-width:100%;height:auto}pre{white-space:pre-wrap}body{overflow-wrap:anywhere}
  </style></head><body${sv.columnCount === 2 ? '' : ' class="reader-col"'}>${safeContent.value}</body></html>`
})

function onIframeLoad(): void {
  const doc = iframeRef.value?.contentDocument
  if (!doc) return
  restoreScroll()
  doc.addEventListener('scroll', onScroll, { passive: true })
  doc.addEventListener('keydown', event => {
    const forwarded = new KeyboardEvent('keydown', {
      key: event.key, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey,
      altKey: event.altKey, metaKey: event.metaKey, cancelable: true,
    })
    if (!window.dispatchEvent(forwarded)) event.preventDefault()
  })
}
</script>

<style scoped>
.epub-wrapper { height: 100%; position: relative; background: var(--reader-bg); overflow: auto; }
.epub-wrapper.paginated { overflow: hidden; perspective: 1600px; }
.epub-iframe { width: 100%; height: 100%; border: none; display: block; }
.page-clip { height: 100%; width: 100%; overflow: hidden; position: relative; }
.epub-page-content { overflow-wrap: anywhere; width: 100%; will-change: transform; }
.epub-page-content :deep(img) { max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain; break-inside: avoid; }
.epub-page-content :deep(pre) { white-space: pre-wrap; }
.epub-page-content :deep(table) { table-layout: fixed; width: 100%; }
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

.page-clip { touch-action: pan-y; user-select: text; overflow: clip; }
.page-indicator {
  position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%);
  font-size: 12px; color: var(--reader-text-secondary, #888); opacity: 0.7;
  background: rgba(127,127,127,0.12); backdrop-filter: blur(6px);
  padding: 3px 14px; border-radius: 11px; z-index: 8; pointer-events: none;
  letter-spacing: 0.5px;
}
.measuring-hint { position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%); font-size: 12px; color: #999; z-index: 4; pointer-events: none; }
</style>
