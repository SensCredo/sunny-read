// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { useReaderStore } from '@/stores/readerStore'
import TxtRenderer from '@/components/reader/TxtRenderer.vue'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('以相同章节比例恢复滚动、翻页和双栏位置，测量不覆盖 CSS 分栏', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(2400)
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(800)
  const width = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(4000)
  const app = createApp(TxtRenderer)
  app.use(createPinia())
  const reader = useReaderStore()
  reader.content = '章节正文'
  reader.position.cfi = 'frac:0.50000'
  const root = document.createElement('div')
  app.mount(root)
  expect(root.querySelector('.txt-scroll')?.scrollTop).toBe(900)
  reader.settings = { ...reader.settings, readingMode: 'paginated' }
  await nextTick()
  const el = root.querySelector<HTMLElement>('.txt-page-content')!
  expect(root.querySelector('.page-indicator')?.textContent).toBe('3 / 5')
  expect(el.style.transform).toBe('translateX(-1600px)')
  width.mockReturnValue(2400)
  reader.settings = { ...reader.settings, columnCount: 2, marginHorizontal: 36 }
  await nextTick()
  expect(root.querySelector('.page-indicator')?.textContent).toBe('2 / 3')
  expect(el.style.columnCount).toBe('2')
  expect(el.style.columnGap).toBe('72px')
  expect(el.style.height).toBe('100%')
  reader.settings = { ...reader.settings, readingMode: 'scroll', columnCount: 1 }
  await nextTick()
  expect(root.querySelector('.txt-scroll')?.scrollTop).toBe(900)
  app.unmount()
})
