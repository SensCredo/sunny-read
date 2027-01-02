// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { createApp, h, ref, type Component } from 'vue'
import MatchText from '@/components/search/MatchText.vue'
import { sanitizeBookHtml } from '@/utils/bookHtml'
import { useReaderKeyboard } from '@/composables/useReaderKeyboard'

function mountFixture(component: Component, el: HTMLElement, props?: Record<string, string>) {
  const app = createApp(component, props)
  app.mount(el)
  return app
}

it('保留正文、注音和内嵌图片，移除文档样式、脚本和外部资源', () => {
  const html = sanitizeBookHtml(
    '<style>p{color:red}</style><h1>标题</h1><ruby>字<rt>zi</rt></ruby>' +
    '<p style="color: red" onclick="test()">段落</p><script>test()</script>' +
    '<iframe></iframe><img src="https://example.org/a.png"><img src="sunny-image-0">' +
    '<img src="sunny-image-0"><img src="data:image/png;base64,UNVALIDATED">',
    ['data:image/png;base64,AAAA'],
  )
  expect(html).toContain('<h1>标题</h1>')
  expect(html).toContain('<rt>zi</rt>')
  expect(html).toContain('<p>段落</p>')
  expect(html).toContain('data:image/png;base64,AAAA')
  expect(html.match(/data:image/g)).toHaveLength(1)
  expect(html).not.toContain('UNVALIDATED')
  expect(html).not.toMatch(/script|style|onclick|iframe|example.org/)
})

it('书名和搜索片段按纯文本显示，并按字面高亮特殊字符', () => {
  const el = document.createElement('div')
  const app = mountFixture(MatchText, el, { text: '<img> [a&b]', query: '[a&b]' })
  expect(el.querySelector('img')).toBeNull()
  expect(el.querySelector('mark')?.textContent).toBe('[a&b]')
  app.unmount()
})

it('搜索框中的方向键只移动光标，退出阅读后解绑快捷键', () => {
  const handler = vi.fn()
  const el = document.createElement('div')
  document.body.append(el)
  const app = mountFixture({
    setup() {
      useReaderKeyboard(ref([{ key: 'ArrowLeft', description: '上一页', handler }]))
      return () => h('input')
    },
  }, el)
  const key = () => new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
  el.querySelector('input')!.dispatchEvent(key())
  expect(handler).not.toHaveBeenCalled()
  window.dispatchEvent(key())
  app.unmount()
  window.dispatchEvent(key())
  expect(handler).toHaveBeenCalledTimes(1)
  el.remove()
})
