import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { watch } from 'vue'
import { useStatisticsStore } from '@/stores/statisticsStore'
import { onFinishReaderFlip } from '@/composables/readerBus'
import { useReaderStore } from '@/stores/readerStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { parseBookmarkPosition } from '@/utils/bookmark'

const mocks = vi.hoisted(() => ({
  read: vi.fn(), save: vi.fn(), time: vi.fn(), progress: vi.fn(), set: vi.fn(), get: vi.fn(),
}))

vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.read }))
vi.mock('@/db', () => ({ getDb: async () => ({}) }))
vi.mock('@/db/queries/books', () => ({
  getBookById: async (_db: unknown, id: string) => ({ id, format: 'txt', filePath: 'demo.txt' }),
}))
vi.mock('@/db/queries/chapters', () => ({
  getChaptersByBookId: async (_db: unknown, bookId: string) =>
    ['a', 'b', 'c'].map(id => ({ id, href: id, bookId, children: [] })),
}))
vi.mock('@/db/queries/reading', () => ({ getProgress: mocks.progress, saveProgress: mocks.save, insertReadingStat: mocks.time }))
vi.mock('@/db/queries/settings', () => ({ getSetting: mocks.get, setSetting: mocks.set }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  setActivePinia(createPinia())
  mocks.read.mockImplementation(async (_: string, { href }: { href: string }) => ({ content: href }))
  mocks.progress.mockResolvedValue({
    bookId: 'book', chapterId: 'b', cfi: 'frac:0.50000', percentage: 0.5, characterOffset: 40,
  })
})

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

it('关窗完成翻页并等待在途计时和尾段入库，重复关闭不重复保存', async () => {
  const reader = useReaderStore()
  const stats = useStatisticsStore()
  await reader.openBook('book')
  let finish!: () => void
  mocks.time.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
  void stats.recordReadingSession('book', 30)
  const off = onFinishReaderFlip(() => reader.setPosition({ percentage: 0.6, cfi: 'frac:0.80000' }))
  const stop = watch(() => reader.isReaderOpen, open => {
    if (!open) void stats.recordReadingSession('book', 7)
  }, { flush: 'sync' })
  try {
    const closing = reader.closeBook()
    expect(await reader.closeBook()).toBe(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.time).toHaveBeenCalledTimes(1)
    expect(reader.currentBook?.id).toBe('book')
    finish()
    expect(await closing).toBe(true)
    expect(mocks.save).toHaveBeenCalledTimes(1)
    expect(mocks.save.mock.calls[0][0]).toMatchObject({ percentage: 0.6, cfi: 'frac:0.80000' })
    expect(mocks.time).toHaveBeenCalledTimes(2)
    expect(stats.totalReadingTime).toBe(37)
  } finally {
    stop()
    off()
  }
})

it('进度或计时写入失败保留正文和位置，重试不会重复累加已提交的时间', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const reader = useReaderStore()
  const stats = useStatisticsStore()
  await reader.openBook('book')
  mocks.time.mockRejectedValue(new Error('busy'))
  await stats.recordReadingSession('book', 9)
  expect(await reader.closeBook()).toBe(false)
  expect(stats.totalReadingTime).toBe(0)
  mocks.time.mockResolvedValue(undefined)
  mocks.save.mockRejectedValueOnce(new Error('full'))
  expect(await reader.closeBook()).toBe(false)
  expect(stats.totalReadingTime).toBe(9)
  expect(reader.isReaderOpen).toBe(true)
  expect(reader.content).toBe('b')
  expect(reader.position.percentage).toBe(0.5)
  expect(await reader.closeBook()).toBe(true)
  expect(stats.totalReadingTime).toBe(9)
  expect(reader.currentBook).toBeNull()
})

it('旧配置中的非法字号和行高不会进入渲染器', async () => {
  mocks.get.mockResolvedValue(JSON.stringify({ fontSize: 999, lineHeight: '1.6', theme: 'missing' }))
  const settings = useSettingsStore()
  await settings.loadSettings()
  expect(settings.settings).toMatchObject({ fontSize: 32, lineHeight: 1.8, theme: 'light' })
})

it('设置页和阅读器共用已保存的配置，滚动模式强制单栏，连续修改保留最后的值', async () => {
  mocks.get.mockResolvedValue(JSON.stringify({ fontSize: 22, readingMode: 'scroll', columnCount: 2 }))
  const settings = useSettingsStore()
  const reader = useReaderStore()
  await Promise.all([settings.loadSettings(), reader.openBook('book')])
  expect(mocks.get).toHaveBeenCalledTimes(1)
  expect(reader.settings).toMatchObject({ columnCount: 1, fontSize: 22 })
  await Promise.all([reader.updateSettings({ fontSize: 23 }), settings.updateSettings({ fontSize: 24 })])
  expect(reader.settings.fontSize).toBe(24)
  expect(JSON.parse(mocks.set.mock.calls.at(-1)![2]).fontSize).toBe(24)
  await settings.resetDefaults()
  expect(reader.settings.fontSize).toBe(18)
})

it('重新打开后立即退出仍保留章节内进度，且没有延迟的二次写入', async () => {
  const reader = useReaderStore()
  await reader.openBook('book')
  await reader.closeBook()
  await vi.advanceTimersByTimeAsync(3000)
  expect(mocks.save).toHaveBeenCalledTimes(1)
  expect(mocks.save.mock.calls[0][0]).toMatchObject({ chapterId: 'b', percentage: 0.5, characterOffset: 40 })
  expect(mocks.save.mock.calls[0][1]).toBe(1)
})

it('跨章书签优先于上次位置，同章旧书签回到章首', async () => {
  const reader = useReaderStore()
  await reader.openBook('book', { chapterId: 'c', frac: 0.7 })
  expect(reader.position.percentage).toBeCloseTo(0.9)
  expect(reader.position.cfi).toBe('frac:0.70000')
  await reader.goToBookmark('c', null)
  expect(reader.position.cfi).toBe('frac:0.00000')
  expect(reader.position.characterOffset).toBe(0)
})

it('进度条能到达书尾，反向翻页进入上一章末尾', async () => {
  const reader = useReaderStore()
  await reader.openBook('book')
  await reader.seekToRatio(1)
  expect(reader.position.percentage).toBe(1)
  expect(parseBookmarkPosition(reader.position.cfi)).toBe(1)
  reader.settings.readingMode = 'paginated'
  await reader.navigatePrev()
  expect(reader.position).toMatchObject({ chapterId: 'b', cfi: 'frac:1.00000' })
})

it('较早的请求后完成时不能覆盖新章节', async () => {
  const reader = useReaderStore()
  await reader.openBook('book')
  let finish!: (value: { content: string }) => void
  mocks.read.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const slow = reader.goToBookmark('c', 0.8)
  await reader.goToBookmark('a', 0.4)
  finish({ content: 'late' })
  await slow
  expect(reader.content).toBe('a')
  expect(reader.position.cfi).toBe('frac:0.40000')
})

it('读取失败时不覆盖已保存的进度', async () => {
  const reader = useReaderStore()
  mocks.read.mockRejectedValueOnce(new Error('missing file'))
  await reader.openBook('book')
  expect(reader.loadError).toContain('missing file')
  await reader.closeBook()
  expect(mocks.save).not.toHaveBeenCalled()
})

it('退出后不应用迟到的章节，下一本书不继承旧位置', async () => {
  const reader = useReaderStore()
  await reader.openBook('book')
  const pending = reader.goToBookmark('c', 0.9)
  await reader.closeBook()
  await pending
  expect(reader.currentChapter).toBeNull()
  mocks.progress.mockResolvedValueOnce(null)
  await reader.openBook('other')
  expect(reader.position).toMatchObject({ bookId: 'other', chapterId: 'a', percentage: 0 })
})
