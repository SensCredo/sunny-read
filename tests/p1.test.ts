// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { textIndex, linkTarget } from '@/utils/textAnchor'
import { sanitizeBookHtml } from '@/utils/bookHtml'
import { splitActiveTime } from '@/composables/useReadingTimer'
import { useBookmarkStore } from '@/stores/bookmarkStore'
import { useNoteStore } from '@/stores/noteStore'
import { useStatisticsStore } from '@/stores/statisticsStore'
import { problem } from '@/utils/storageNotice'

const query = vi.hoisted(() => vi.fn())
vi.mock('@/db', () => ({ getDb: async () => ({ query }) }))
afterEach(() => { vi.resetAllMocks() })

it('跨内联标签、表情和重复短句定位，字号不影响锚点', () => {
  const root = document.createElement('main')
  root.innerHTML = '📖桑<em>葚</em> [a] 桑葚'
  const index = textIndex(root)
  expect(index.match('桑葚', 0)?.toString()).toBe('桑葚')
  expect(index.match('[a]', 0)?.toString()).toBe('[a]')
  expect(index.match('桑葚', 1)?.startOffset).toBe(5)
  root.style.fontSize = '32px'
  expect(textIndex(root).quote('text:2', '桑葚')?.toString()).toBe('桑葚')
  expect(index.quote('text:0', '桑葚')).toBeUndefined()
})
it('脚注只保留书内目标，外链和伪造跳转属性无效', () => {
  const html = sanitizeBookHtml('<a href="../b.xhtml#n">注</a><a href="https://x" data-jump="x">外部</a><p id="n">注释</p>')
  expect(html).toContain('data-jump="../b.xhtml#n"')
  expect(html).toContain('data-anchor="n"')
  expect(html).not.toMatch(/href=|https:|data-jump="x"/)
  expect(linkTarget('../b.xhtml#n','OPS/text/a.xhtml')).toEqual({ path:'OPS/b.xhtml', fragment:'n' })
  expect(linkTarget('//outside','a')).toBeUndefined()
})
it('按本地午夜拆分时长，休眠、时间倒退不累计', () => {
  const midnight = new Date(2026, 1, 1).getTime()
  const add = vi.fn()
  splitActiveTime(midnight-12000,midnight+18000,add)
  splitActiveTime(midnight,midnight+300000,add)
  splitActiveTime(midnight,midnight-100,add)
  expect(add.mock.calls).toEqual([['2026-01-31',12000],['2026-02-01',18000]])
})
it('纯翻页和计时合并到同日统计', async () => {
  setActivePinia(createPinia())
  const stats = useStatisticsStore()
  await stats.recordReadingSession('b',0,1,'2026-02-01')
  await stats.recordReadingSession('b',12,0,'2026-02-01')
  expect(stats.totalPagesRead).toBe(1)
  expect(stats.totalReadingTime).toBe(12)
})
it('书签和笔记写入失败返回失败状态，重试可成功', async () => {
  setActivePinia(createPinia())
  query.mockRejectedValueOnce('full').mockRejectedValueOnce('full').mockResolvedValue([])
  expect(await useBookmarkStore().editBookmark('m', { note:'草稿' })).toBe(false)
  expect(await useNoteStore().updateHighlightNote('h','草稿')).toBe(false)
  expect(problem.value).toContain('草稿')
  expect(await useNoteStore().updateHighlightNote('h','草稿')).toBe(true)
})
