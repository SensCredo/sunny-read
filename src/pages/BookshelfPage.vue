<template>
  <DefaultLayout>
    <div class="bookshelf-page">
      <BookshelfToolbar @import="showImportDialog = true" />
      <div class="bookshelf-main">
        <CategorySidebar />
        <div
          class="bookshelf-content"
          @contextmenu.prevent
          @dragover.prevent
          @drop.prevent="handleDrop"
          @dragenter.prevent
        >
          <LoadingSpinner v-if="bookStore.loading" message="加载书库..." />
          <EmptyState
            v-else-if="bookStore.loadError"
            message="书库加载失败"
            :description="bookStore.loadError"
          >
            <n-button
              type="primary"
              @click="bookStore.loadBooks()"
            >
              重新加载
            </n-button>
          </EmptyState>
          <EmptyState
            v-else-if="bookStore.filteredBooks.length === 0 && !bookStore.loading"
            :message="bookStore.books.length ? '没有符合条件的书籍' : '还没有添加任何书籍'"
            :description="bookStore.books.length ? '请调整搜索关键词或切换书籍分类' : '点击上方「导入」按钮或拖拽文件到此处来添加你的第一本书'"
          >
            <n-button type="primary" size="large" @click="showImportDialog = true">
              <template #icon><n-icon><AddOutline /></n-icon></template>
              导入书籍
            </n-button>
          </EmptyState>

          <template v-else>
            <BookGrid v-if="bookshelfStore.viewMode === 'grid'" @contextmenu="handleContextMenu" />
            <BookList v-else-if="bookshelfStore.viewMode === 'list'" @contextmenu="handleContextMenu" />
            <BookCardView v-else @contextmenu="handleContextMenu" />
          </template>
        </div>
      </div>
    </div>

    <ImportDialog v-model:show="showImportDialog" />
    <BookDetailDrawer v-model:show="showDetail" :book="selectedBook" />
    <ContextMenu
      :show="contextMenu.show" :x="contextMenu.x" :y="contextMenu.y" :book="contextMenu.book!"
      @close="contextMenu.show = false" @open="handleOpenBook" @edit="handleEditBook"
      @delete="handleDeleteBook" @status-change="handleStatusChange"
    />
  </DefaultLayout>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { AddOutline } from '@vicons/ionicons5'
import { useNotification } from 'naive-ui'
import DefaultLayout from '@/layouts/DefaultLayout.vue'
import BookshelfToolbar from '@/components/bookshelf/BookshelfToolbar.vue'
import CategorySidebar from '@/components/bookshelf/CategorySidebar.vue'
import BookGrid from '@/components/bookshelf/BookGrid.vue'
import BookList from '@/components/bookshelf/BookList.vue'
import BookCardView from '@/components/bookshelf/BookCard.vue'
import ImportDialog from '@/components/bookshelf/ImportDialog.vue'
import BookDetailDrawer from '@/components/bookshelf/BookDetailDrawer.vue'
import ContextMenu from '@/components/common/ContextMenu.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { useBookStore } from '@/stores/bookStore'
import { useDeleteBook } from '@/composables/useDeleteBook'
import { useBookshelfStore } from '@/stores/bookshelfStore'
import type { Book } from '@/types'

const router = useRouter()
const bookStore = useBookStore()
const bookshelfStore = useBookshelfStore()
const notification = useNotification()

const showImportDialog = ref(false)
const showDetail = ref(false)
const selectedBook = ref<Book | null>(null)
let unlisten: (() => void) | null = null

const contextMenu = reactive({ show: false, x: 0, y: 0, book: null as Book | null })

onMounted(async () => {
  await bookStore.loadBooks()
  try {
    const { listen } = await import('@tauri-apps/api/event')
    unlisten = await listen<{ paths: string[] }>('tauri://drag-drop', async (event) => {
      if (event.payload?.paths?.length) {
        const count = await bookStore.importBatch(event.payload.paths)
        if (count > 0) {
          notification.success({ title: '导入完成', description: `成功导入 ${count} 本书`, duration: 3000 })
        } else if (bookStore.lastImportError) {
          notification.error({ title: '导入失败', description: bookStore.lastImportError, duration: 5000 })
        }
      }
    })
  } catch (e) { console.warn('Drag-drop listener:', e) }
})

onUnmounted(() => { if (unlisten) unlisten() })

function handleContextMenu(event: { book: Book; x: number; y: number }): void {
  contextMenu.show = true; contextMenu.x = event.x; contextMenu.y = event.y; contextMenu.book = event.book
}
function handleOpenBook(bookId: string): void { contextMenu.show = false; router.push(`/reader/${bookId}`) }
function handleEditBook(bookId: string): void {
  contextMenu.show = false
  selectedBook.value = bookStore.getBookById(bookId) || null
  if (selectedBook.value) showDetail.value = true
}
const confirmDelete = useDeleteBook()
function handleDeleteBook(bookId: string): void {
  contextMenu.show = false
  confirmDelete(bookId)
}
async function handleStatusChange(bookId: string, status: string): Promise<void> {
  contextMenu.show = false
  await bookStore.updateBookMeta(bookId, { status: status as Book['status'] })
}

async function handleDrop(event: DragEvent): Promise<void> {
  if (!event.dataTransfer?.files.length) return
  const paths: string[] = []
  for (let i = 0; i < event.dataTransfer.files.length; i++) {
    const f = event.dataTransfer.files[i] as File & { path?: string }
    if (f.path) paths.push(f.path)
  }
  if (paths.length) {
    const count = await bookStore.importBatch(paths)
    if (count > 0) {
      notification.success({ title: '导入完成', description: `成功导入 ${count} 本书`, duration: 3000 })
    } else if (bookStore.lastImportError) {
      notification.error({ title: '导入失败', description: bookStore.lastImportError, duration: 5000 })
    }
  }
}
</script>

<style scoped>
.bookshelf-page { height: 100%; display: flex; flex-direction: column; }
.bookshelf-main { display: flex; flex: 1; overflow: hidden; }
.bookshelf-content { flex: 1; overflow-y: auto; padding: 24px; background: var(--app-bg); }
</style>
