import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBookStore } from '@/stores/bookStore'

const mocks = vi.hoisted(() => ({
  parse: vi.fn(), find: vi.fn(), list: vi.fn(), insert: vi.fn(), remove: vi.fn(), chapters: vi.fn(),
}))
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.parse }))
vi.mock('@/db', () => ({ getDb: async () => ({}) }))
vi.mock('@/db/queries/books', () => ({
  getBookByFilePath: mocks.find, getAllBooks: mocks.list, insertBook: mocks.insert, deleteBook: mocks.remove,
}))
vi.mock('@/db/queries/chapters', () => ({ insertChapters: mocks.chapters }))

beforeEach(() => {
  vi.resetAllMocks()
  setActivePinia(createPinia())
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks() })

it('重复路径不重新解析，也不清理已有书籍', async () => {
  mocks.find.mockResolvedValue({ id: 'kept' })
  expect(await useBookStore().importBook('demo.txt')).toBeNull()
  expect(mocks.parse).not.toHaveBeenCalled()
  expect(mocks.remove).not.toHaveBeenCalled()
})

it('目录写入失败仅撤销新建的书籍，批量进度仍能完成', async () => {
  mocks.parse.mockResolvedValue({ format: 'txt', chapters: [{ id: 'first' }] })
  mocks.chapters.mockRejectedValueOnce(new Error('write failed'))
  const books = useBookStore()
  expect(await books.importBatch(['failed.txt', 'ok.txt'])).toBe(1)
  expect(mocks.remove).toHaveBeenCalledTimes(1)
  expect(mocks.remove.mock.calls[0][1]).toBe(mocks.insert.mock.calls[0][1].id)
  expect(books.books.map(book => book.filePath)).toEqual(['ok.txt'])
  expect(books.importProgress).toEqual({ current: 2, total: 2 })
  expect(books.importing).toBe(false)
})

it('书架筛选不缩小其他页面能查询到的书库', async () => {
  mocks.list.mockResolvedValue([{ status: 'unread' }, { status: 'reading' }])
  const books = useBookStore()
  books.setFilter({ status: 'reading' })
  await books.loadBooks()
  expect(mocks.list.mock.calls[0][1].filter).toBeUndefined()
  expect(books.filteredBooks).toHaveLength(1)
  books.setFilter({})
  expect(books.filteredBooks).toHaveLength(2)
})
