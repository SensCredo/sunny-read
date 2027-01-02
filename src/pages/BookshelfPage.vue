<template>
  <DefaultLayout>
    <div class="bookshelf-page">
      <BookshelfToolbar @import="showImportDialog = true" />
      <div class="bookshelf-main">
        <CategorySidebar />
        <div
          class="bookshelf-content"
          @contextmenu.prevent
        >
          <LoadingSpinner
            v-if="bookStore.loading"
            :message="tr('ui.loading')"
          />
          <EmptyState
            v-else-if="bookStore.loadError"
            :message="tr('ui.loadFailed')"
            :description="bookStore.loadError"
          >
            <n-button
              type="primary"
              @click="bookStore.loadBooks()"
            >
              {{ tr('ui.reload') }}
            </n-button>
          </EmptyState>
          <EmptyState
            v-else-if="bookStore.filteredBooks.length === 0 && !bookStore.loading"
            :message="bookStore.books.length ? tr('ui.noMatch') : tr('bookshelf.empty')"
            :description="bookStore.books.length ? tr('ui.refine') : tr('bookshelf.emptyHint')"
          >
            <n-button
              type="primary"
              size="large"
              @click="showImportDialog = true"
            >
              <template #icon>
                <n-icon><AddOutline /></n-icon>
              </template>
              {{ tr('bookshelf.importBook') }}
            </n-button>
          </EmptyState>

          <template v-else>
            <BookGrid
              v-if="bookshelfStore.viewMode === 'grid'"
              @contextmenu="handleContextMenu"
            />
            <BookList
              v-else-if="bookshelfStore.viewMode === 'list'"
              @contextmenu="handleContextMenu"
            />
            <BookCardView
              v-else
              @contextmenu="handleContextMenu"
            />
          </template>
        </div>
      </div>
    </div>

    <ImportDialog v-model:show="showImportDialog" />
    <BookDetailDrawer
      v-model:show="showDetail"
      :book="selectedBook"
    />
    <ContextMenu
      :show="contextMenu.show"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :book="contextMenu.book!"
      @close="contextMenu.show = false"
      @open="handleOpenBook"
      @edit="handleEditBook"
      @delete="handleDeleteBook"
      @status-change="handleStatusChange"
    />
  </DefaultLayout>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { ref, onMounted, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { AddOutline } from '@vicons/ionicons5'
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

const showImportDialog = ref(false)
const showDetail = ref(false)
const selectedBook = ref<Book | null>(null)

const contextMenu = reactive({ show: false, x: 0, y: 0, book: null as Book | null })

onMounted(() => bookStore.loadBooks())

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

</script>

<style scoped>
.bookshelf-page { height: 100%; display: flex; flex-direction: column; }
.bookshelf-main { display: flex; flex: 1; overflow: hidden; }
.bookshelf-content { flex: 1; min-width: 0; overflow: hidden; padding: 24px; background: var(--app-bg); }
@media(max-width: 960px) { .bookshelf-content { padding: 12px; } }
</style>
