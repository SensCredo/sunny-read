import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBookStore } from '@/stores/bookStore'

const mocks = vi.hoisted(() => ({
  plan: vi.fn(), importBook: vi.fn(), list: vi.fn(),
}))
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (name: string, { paths }: { paths: string[] }) => name === 'plan_import' ? mocks.plan(paths) : undefined,
}))
vi.mock('@/db', () => ({ getDb: async () => ({}) }))
vi.mock('@/db/queries/books', () => ({ importBook: mocks.importBook, getAllBooks: mocks.list }))

beforeEach(() => {
  vi.resetAllMocks()
  mocks.plan.mockImplementation((paths: string[]) => paths.map(path => ({ path })))
  setActivePinia(createPinia())
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks() })

it('升级失败显示原因，重新加载成功才显示空书库', async () => {
  const books = useBookStore()
  mocks.list.mockRejectedValueOnce('旧书库外键检查失败').mockResolvedValueOnce([])
  await books.loadBooks()
  expect(books.loadError).toContain('外键检查失败')
  expect(books.loading).toBe(false)
  await books.loadBooks()
  expect(books.loadError).toBe('')
  expect(books.books).toEqual([])
})

it('重复导入错误不改变内存书库', async () => {
  mocks.importBook.mockRejectedValue(new Error('该文件已在书库中'))
  const books = useBookStore()
  expect(await books.importBook('demo.txt')).toBeNull()
  expect(books.lastImportError).toContain('已在书库')
  expect(books.books).toHaveLength(0)
})

it('单本事务失败后仍能完成剩余导入', async () => {
  mocks.importBook.mockRejectedValueOnce(new Error('write failed')).mockResolvedValueOnce({ filePath: 'ok.txt' })
  const books = useBookStore()
  expect(await books.importBatch(['failed.txt', 'ok.txt'])).toBe(1)
  expect(books.books.map(book => book.filePath)).toEqual(['ok.txt'])
  expect(books.importProgress).toEqual({ current: 2, total: 2 })
  expect(books.importing).toBe(false)
})

it('书架筛选不缩小其他页面能查询到的书库', async () => {
  mocks.list.mockResolvedValue([{ status: 'unread' }, { status: 'reading' }])
  const books = useBookStore()
  books.setFilter({ status: 'reading' })
  await books.loadBooks()
  expect(mocks.list.mock.calls[0][1]).toBeUndefined()
  expect(books.filteredBooks).toHaveLength(1)
  books.setFilter({})
  expect(books.filteredBooks).toHaveLength(2)
})

it('扫描期间取消，不导入迟到的结果', async () => {
  const store = useBookStore()
  const job = store.importBatch(['dir', 'dir'])
  store.cancelImport()
  await job
  expect(mocks.importBook).not.toHaveBeenCalled()
  expect(store.results).toEqual([{ path: 'dir', state: 'cancelled' }])
})

it('取消时完成当前文件，重试只处理出错目录和已取消文件', async () => {
  const store = useBookStore()
  mocks.plan.mockResolvedValueOnce([{path:'sub', error:'denied'}, {path:'a'}, {path:'a'}, {path:'b'}])
  mocks.importBook.mockImplementationOnce(() => {
    store.cancelImport()
    return {id:'a'}
  }).mockImplementation((_, path) => ({ id:path }))
  expect(await store.importBatch(['folder'])).toBe(1)
  expect(store.results.map(r => r.state)).toEqual(['failed','done','cancelled'])
  expect(store.summary).toEqual({done:1, failed:1})
  expect(await store.retryImports()).toBe(2)
  expect(mocks.plan).toHaveBeenLastCalledWith(['sub','b'])
  expect(store.summary).toEqual({done:3, failed:0})
  expect(mocks.importBook).toHaveBeenCalledTimes(3)
})
