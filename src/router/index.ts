import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'bookshelf',
    component: () => import('@/pages/BookshelfPage.vue'),
    meta: { title: '书架 - Sunny Puzzle' },
  },
  {
    path: '/reader/:bookId',
    name: 'reader',
    component: () => import('@/pages/ReaderPage.vue'),
    meta: { title: '阅读 - Sunny Puzzle', layout: 'reader' },
  },
  {
    path: '/library',
    name: 'library',
    component: () => import('@/pages/LibraryPage.vue'),
    meta: { title: '书库管理 - Sunny Puzzle' },
  },
  {
    path: '/notes',
    name: 'notes',
    component: () => import('@/pages/NotesPage.vue'),
    meta: { title: '笔记 - Sunny Puzzle' },
  },
  {
    path: '/bookmarks',
    name: 'bookmarks',
    component: () => import('@/pages/BookmarksPage.vue'),
    meta: { title: '书签 - Sunny Puzzle' },
  },
  {
    path: '/statistics',
    name: 'statistics',
    component: () => import('@/pages/StatisticsPage.vue'),
    meta: { title: '阅读统计 - Sunny Puzzle' },
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('@/pages/SettingsPage.vue'),
    meta: { title: '设置 - Sunny Puzzle' },
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach((to) => {
  document.title = (to.meta.title as string) || 'Sunny Puzzle'
})

export default router
