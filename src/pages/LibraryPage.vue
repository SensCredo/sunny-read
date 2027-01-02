<template>
  <DefaultLayout>
    <div class="library-page">
      <div class="page-header">
        <h1>{{ tr('nav.library') }}</h1>
        <div class="header-actions">
          <n-button
            type="primary"
            @click="showImport = true"
          >
            <template #icon>
              <n-icon><AddOutline /></n-icon>
            </template>
            {{ tr('bookshelf.import') }}
          </n-button>
        </div>
      </div>

      <EmptyState
        v-if="bookStore.loadError"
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
      <n-data-table
        v-else
        virtual-scroll
        :scroll-x="1190"
        :columns="columns"
        :data="bookStore.books"
        :row-key="(row: Book) => row.id"
        :loading="bookStore.loading"
        :row-props="rowProps"
        flex-height
        style="height: calc(100vh - 140px)"
      />

      <ImportDialog v-model:show="showImport" />
    </div>
  </DefaultLayout>
</template>

<script setup lang="ts">
import i18n, { tr } from '@/i18n'
import { computed } from 'vue'
import { h, ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { invoke } from '@tauri-apps/api/core'
import { NButton, NTag, NIcon, useMessage, useDialog } from 'naive-ui'
import { TrashOutline, EyeOutline } from '@vicons/ionicons5'
import type { DataTableColumn } from 'naive-ui'
import DefaultLayout from '@/layouts/DefaultLayout.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ImportDialog from '@/components/bookshelf/ImportDialog.vue'
import { useBookStore } from '@/stores/bookStore'
import { useDeleteBook } from '@/composables/useDeleteBook'
import type { Book } from '@/types'

const router = useRouter()
const bookStore = useBookStore()
const confirmDelete = useDeleteBook()
const showImport = ref(false)

function formatDate(dateStr: string): string {
  if (!dateStr) return '-'
  return new Date(dateStr).toLocaleDateString(i18n.global.locale.value)
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const statusLabels = computed<Record<string, string>>(() => ({
  unread: tr('bookshelf.unread'), reading: tr('bookshelf.reading'), finished: tr('bookshelf.finished'), abandoned: tr('bookshelf.abandoned'),
}))

const statusTypes: Record<string, 'default' | 'info' | 'success' | 'warning'> = {
  unread: 'default', reading: 'info', finished: 'success', abandoned: 'warning',
}

const message = useMessage()
const dialog = useDialog()
const busy = ref(false)
async function repair(row: Book, command: 'reparse' | 'relink') {
  if (busy.value) return
  busy.value = true
  try {
    const result = await invoke(command, { id: row.id })
    if (!result) return
    await bookStore.loadBooks()
    message.success(command === 'relink' ? tr('ui.linked') : tr('ui.rebuilt', [result]))
  } catch (e) { message.error(String(e)) }
  finally { busy.value = false }
}
function rebuild(row: Book) {
  dialog.warning({
    title: tr('ui.parseAgain') + ' · ' + row.title,
    content: tr('ui.confirmRebuild'),
    positiveText: tr('ui.rebuild'), negativeText: tr('common.cancel'), onPositiveClick: () => repair(row, 'reparse'),
  })
}
const columns = computed<DataTableColumn<Book>[]>(() => [
  { title: tr('ui.title'), key: 'title', width: 280, ellipsis: { tooltip: true } },
  { title: tr('ui.author'), key: 'author', width: 160, ellipsis: { tooltip: true } },
  {
    title: tr('ui.format'), key: 'format', width: 80,
    render(row) { return h(NTag, { size: 'small', bordered: false }, { default: () => row.format.toUpperCase() }) },
  },
  { title: tr('ui.size'), key: 'fileSize', width: 100, render(row) { return formatSize(row.fileSize) } },
  { title: tr('ui.date'), key: 'importDate', width: 120, render(row) { return formatDate(row.importDate) } },
  {
    title: tr('ui.status'), key: 'status', width: 90,
    render(row) {
      return h(NTag, { size: 'small', type: statusTypes[row.status] || 'default', bordered: false },
        { default: () => statusLabels.value[row.status] || row.status })
    },
  },
  {
    title: tr('ui.progress'), key: 'progress', width: 100,
    render(row) { return `${Math.round(row.progress * 100)}%` },
  },
  {
    title: tr('ui.actions'), key: 'actions', width: 260, fixed: 'right',
    render(row) {
      return h('div', { style: { display: 'flex', gap: '4px' } }, [
        h(NButton, { size: 'tiny', text: true, 'aria-label': tr('ui.open') + ' ' + row.title, onClick: () => router.push(`/reader/${row.id}`) },
          { icon: () => h(NIcon, null, { default: () => h(EyeOutline) }) }),
        h(NButton, { size: 'tiny', disabled: busy.value, onClick: () => repair(row, 'relink') }, { default: () => tr('ui.link') }),
        row.format === 'txt' && h(NButton, { size: 'tiny', disabled: busy.value, onClick: () => rebuild(row) }, { default: () => tr('ui.rebuild') }),
        h(NButton, { size: 'tiny', text: true, 'aria-label': tr('ui.deleteBook') + ' ' + row.title, type: 'error', onClick: () => confirmDelete(row.id) },
          { icon: () => h(NIcon, null, { default: () => h(TrashOutline) }) }),
      ])
    },
  },
])

function rowProps(row: Book) {
  return {
    style: 'cursor: pointer',
    onDblclick: () => router.push(`/reader/${row.id}`),
  }
}

onMounted(async () => {
  await bookStore.loadBooks()
})
</script>

<style scoped>
.library-page { padding: 24px; height: 100%; display: flex; flex-direction: column; }
.page-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.page-header h1 { font-size: 22px; font-weight: 700; }
.header-actions { display: flex; gap: 8px; }
</style>
