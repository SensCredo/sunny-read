import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { routerKey } from 'vue-router'
import { useBookStore } from '@/stores/bookStore'
import { useReaderStore } from '@/stores/readerStore'
import BookGrid from '@/components/bookshelf/BookGrid.vue'
import Progress from '@/components/reader/ReadingProgressBar.vue'
import App from '@/App.vue'
import router from '@/router'
import i18n from '@/i18n'
import type { Book } from '@/types'

export async function checkShelf(host: HTMLElement, log: string[], assert: (ok: unknown, msg: string) => void, wait: () => Promise<void>) {
  const books = Array.from({ length: 1000 }, (_, i) => ({
    id: String(i), title: 'Book ' + i, author: 'Author', format: 'epub', progress: 0.15,
  } as Book))
  // A tall viewport forces the same grid to render every row, including all child components.
  for (const full of [false, true]) {
    host.style.height = full ? '100000px' : '520px'
    host.style.width = '780px'
    const app = createApp(BookGrid).use(createPinia()).provide(routerKey, router)
    useBookStore().books = books
    const heap = () => (performance as Performance & {memory?: {usedJSHeapSize:number}}).memory?.usedJSHeapSize ?? 0
    const before = heap()
    const start = performance.now()
    app.mount(host)
    await nextTick()
    const items = host.querySelectorAll<HTMLElement>('[data-index]')
    items[items.length - 1].getBoundingClientRect()
    const ms = Math.round(performance.now() - start)
    log.push(JSON.stringify({ full, ms, nodes: host.querySelectorAll('*').length, items: items.length, heapDelta: heap() - before }))
    assert(full ? items.length === 1000 : items.length <= 16, 'grid item count')
    if (!full) {
      items[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
      await nextTick()
      assert(document.activeElement?.getAttribute('data-index') === '999', 'End key')
      host.style.width = '410px'
      await wait()
      assert(host.querySelectorAll('[data-index]').length <= 8, 'grid resize')
    }
    app.unmount()
  }
  host.style.cssText = ''
  log.push(window.innerWidth + 'x' + window.innerHeight)
  assert(window.innerWidth === 800 && window.innerHeight === 600, 'viewport')
  const progress = createApp(Progress).use(createPinia())
  const reader = useReaderStore()
  let ratio = 0
  reader.seekToRatio = value => { ratio = value }
  progress.mount(host)
  const slider = host.querySelector('input')!
  slider.value = '37'
  slider.dispatchEvent(new Event('change'))
  assert(slider.type === 'range' && slider.tabIndex === 0 && ratio === 0.37, 'progress')
  progress.unmount()
  const app = createApp(App).use(createPinia()).use(router).use(i18n)
  await router.isReady()
  const errors: unknown[] = []
  app.config.errorHandler = e => { errors.push(e) }
  app.mount(host)
  for (const path of ['/', '/library', '/notes', '/bookmarks', '/statistics', '/settings']) {
    await router.push(path)
    await wait()
    for (const lang of ['en', 'zh-CN'] as const) {
      i18n.global.locale.value = lang
      await nextTick()
      const active = host.querySelector<HTMLElement>('[aria-current=page]')
      assert(active?.textContent?.trim() && document.title.startsWith(active.textContent.trim()), 'navigation ' + path + ' ' + document.title)
      if (lang === 'en') assert(!/[\u4e00-\u9fff]/.test(host.innerText), 'English ' + path + host.innerText)
      for (const el of host.querySelectorAll<HTMLElement>('.app-content, .toolbar, .page-header, .settings-page, .bookshelf-page, .theme-select-row')) {
        assert(el.scrollWidth <= el.clientWidth + 1, path + ' overflow ' + el.className + ' ' + el.scrollWidth + '/' + el.clientWidth)
      }
      if (path === '/') assert(host.querySelector('[data-index]'), 'book not rendered')
      if (path === '/settings') assert(host.querySelector('button.theme-chip[aria-pressed]'), 'theme selection')
    }
    log.push(path)
  }
  await router.push('/reader/demo')
  await wait()
  assert(useReaderStore().currentChapter?.id === 'intro', 'reader chapter')
  const settings = host.querySelector<HTMLButtonElement>('.toolbar-right button:last-child')!
  settings.click()
  await wait()
  for (const lang of ['en', 'zh-CN'] as const) {
    i18n.global.locale.value = lang
    await nextTick()
    for (const button of host.querySelectorAll<HTMLButtonElement>('.reader-toolbar button')) {
      const rect = button.getBoundingClientRect()
      assert(button.tabIndex >= 0 && rect.left >= 0 && rect.right <= innerWidth &&
        (button.textContent?.trim() || button.getAttribute('aria-label')), 'toolbar ' + button.outerHTML.slice(0, 120))
    }
    const panel = document.querySelector<HTMLElement>('.reader-settings')!
    assert(panel?.querySelectorAll('button.theme-swatch').length === 5, 'reading themes')
    const rect = panel.getBoundingClientRect()
    assert(rect.top >= 0 && rect.bottom <= innerHeight && panel.scrollWidth <= panel.clientWidth + 1,
      'settings panel ' + JSON.stringify(rect) + ' ' + panel.scrollWidth + '/' + panel.clientWidth)
    if (lang === 'en') assert(!/[\u4e00-\u9fff]/.test(panel.innerText + host.innerText), 'English reader')
  }
  assert(errors.length === 0, 'Vue errors ' + String(errors))
  log.push('/reader')
  app.unmount()
}
