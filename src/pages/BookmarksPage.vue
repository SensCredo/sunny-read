<template>
  <DefaultLayout>
    <div class="bookmarks-page">
      <div class="page-header">
        <h1>{{ t('bookmarks.title') }}</h1>
        <n-select
          v-model:value="filterBookId"
          :options="bookOptions"
          :placeholder="t('bookmarks.filter')"
          clearable
          size="small"
          style="width: 200px"
        />
      </div>

      <BookmarkList
        :bookmarks="filteredBookmarks"
        :loading="bookmarkStore.loading"
        @go-to="handleGoTo"
        @edit="handleEdit"
        @delete="handleDelete"
      />

      <BookmarkEditDialog
        v-model:show="showEdit"
        :bookmark="editingBookmark"
        @save="handleSave"
      />
    </div>
  </DefaultLayout>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import DefaultLayout from '@/layouts/DefaultLayout.vue'
import BookmarkList from '@/components/bookmarks/BookmarkList.vue'
import BookmarkEditDialog from '@/components/bookmarks/BookmarkEditDialog.vue'
import { useBookmarkStore } from '@/stores/bookmarkStore'
import { useBookStore } from '@/stores/bookStore'
import { parseBookmarkPosition } from '@/utils/bookmark'
import type { Bookmark } from '@/types'

const { t } = useI18n()
const router = useRouter()
const bookmarkStore = useBookmarkStore()
const bookStore = useBookStore()
const filterBookId = ref<string | null>(null)
const showEdit = ref(false)
const editingBookmark = ref<Bookmark | null>(null)

const bookOptions = computed(() => [
  { label: t('bookmarks.filterAll'), value: null },
  ...bookStore.books.map(b => ({ label: b.title, value: b.id })),
])

const filteredBookmarks = computed(() =>
  filterBookId.value
    ? bookmarkStore.bookmarks.filter(b => b.bookId === filterBookId.value)
    : bookmarkStore.bookmarks
)

onMounted(async () => {
  await bookmarkStore.loadBookmarks()
  if (bookStore.books.length === 0) await bookStore.loadBooks()
})

function handleGoTo(bm: Bookmark): void {
  const frac = parseBookmarkPosition(bm.position)
  router.push({
    path: `/reader/${bm.bookId}`,
    query: {
      chapter: bm.chapterId ?? undefined,
      frac: frac != null ? String(frac) : undefined,
    },
  })
}

function handleEdit(bm: Bookmark): void {
  editingBookmark.value = bm
  showEdit.value = true
}

async function handleSave(title: string, note: string): Promise<void> {
  if (!editingBookmark.value) return
  await bookmarkStore.editBookmark(editingBookmark.value.id, { title, note })
}

async function handleDelete(id: string): Promise<void> {
  await bookmarkStore.deleteBookmark(id)
}
</script>

<style scoped>
.bookmarks-page { padding: 24px; height: 100%; overflow-y: auto; }
.page-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
.page-header h1 { font-size: 22px; font-weight: 700; }
</style>
