// @vitest-environment jsdom
import { createApp, h, nextTick } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { createPinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import ReaderPage from '@/pages/ReaderPage.vue'
import { useReaderStore } from '@/stores/readerStore'

const calls = vi.hoisted(() => [] as string[])
vi.mock('@/components/reader/ReaderContainer.vue', () => ({ default: { render: () => null } }))
vi.mock('@/layouts/ReaderLayout.vue', () => ({ default: { template: '<div><slot /></div>' } }))
vi.mock('naive-ui', () => ({ useDialog: () => ({}), useMessage: () => ({}) }))
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => false,
  invoke: async (cmd: string, payload: { position: { bookId: string } }) => {
    if (cmd === 'save_progress') calls.push('save-' + payload.position.bookId)
    return { content: '正文' }
  },
}))
vi.mock('@/db', () => ({
  getDb: async () => ({ query: async (name: string, [id]: string[]) => {
    if (name === 'book') {
      calls.push('open-' + id)
      return [{ id, format: 'txt', status: 'reading', filePath: 'test.txt' }]
    }
    if (name === 'chapters') return [{ id: 'c', bookId: id, href: 'a' }]
    return []
  } }),
}))

it('路由复用时先保存再打开新书，返回同书另一书签并离开', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path:'/reader/:bookId', component:ReaderPage },
    { path:'/', component:{ render: () => null } },
  ] })
  await router.push('/reader/a?chapter=c&frac=0.5')
  const app = createApp({ render: () => h(RouterView) })
  app.use(createPinia()).use(router).mount(document.createElement('div'))
  const reader = useReaderStore()
  await vi.waitFor(() => expect(reader.position.percentage).toBe(0.5))
  await router.push('/reader/a?chapter=c&frac=0.8')
  await vi.waitFor(() => expect(reader.position.percentage).toBe(0.8))
  await router.push('/reader/b')
  await vi.waitFor(() => expect(reader.currentBook?.id).toBe('b'))
  router.back()
  await vi.waitFor(() => expect(reader.position.percentage).toBe(0.8))
  await router.push('/')
  await nextTick()
  expect(calls).toEqual(['open-a','save-a','open-a','save-a','open-b','save-b','open-a','save-a'])
  expect(reader.currentBook).toBeNull()
  app.unmount()
})
