<template>
  <DefaultLayout>
    <div class="library-page">
      <div class="page-header">
        <h1>书库管理</h1>
        <div class="header-actions">
          <n-button
            type="primary"
            @click="showImport = true"
          >
            <template #icon>
              <n-icon><AddOutline /></n-icon>
            </template>
            导入
          </n-button>
        </div>
      </div>

      <EmptyState
        v-if="bookStore.loadError"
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
      <n-data-table
        v-else
        :scroll-x="1180"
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
  return new Date(dateStr).toLocaleDateString('zh-CN')
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const statusLabels: Record<string, string> = {
  unread: '未读', reading: '阅读中', finished: '已读完', abandoned: '已放弃',
}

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
    message.success(command === 'relink' ? '已重新关联' : '已重建目录，共 ' + result + ' 章')
  } catch (e) { message.error(String(e)) }
  finally { busy.value = false }
}
function rebuild(row: Book) {
  dialog.warning({
    title: '重新解析《' + row.title + '》',
    content: '将按原文范围重建目录，进度和书签比例为估算值。无法映射时全部撤回。建议先在设置中备份。',
    positiveText: '重建目录', negativeText: '取消', onPositiveClick: () => repair(row, 'reparse'),
  })
}
const columns: DataTableColumn<Book>[] = [
  { title: '标题', key: 'title', width: 280, ellipsis: { tooltip: true } },
  { title: '作者', key: 'author', width: 160, ellipsis: { tooltip: true } },
  {
    title: '格式', key: 'format', width: 80,
    render(row) { return h(NTag, { size: 'small', bordered: false }, { default: () => row.format.toUpperCase() }) },
  },
  { title: '文件大小', key: 'fileSize', width: 100, render(row) { return formatSize(row.fileSize) } },
  { title: '导入时间', key: 'importDate', width: 120, render(row) { return formatDate(row.importDate) } },
  {
    title: '状态', key: 'status', width: 90,
    render(row) {
      return h(NTag, { size: 'small', type: statusTypes[row.status] || 'default', bordered: false },
        { default: () => statusLabels[row.status] || row.status })
    },
  },
  {
    title: '进度', key: 'progress', width: 100,
    render(row) { return `${Math.round(row.progress * 100)}%` },
  },
  {
    title: '操作', key: 'actions', width: 220, fixed: 'right',
    render(row) {
      return h('div', { style: { display: 'flex', gap: '4px' } }, [
        h(NButton, { size: 'tiny', text: true, onClick: () => router.push(`/reader/${row.id}`) },
          { icon: () => h(NIcon, null, { default: () => h(EyeOutline) }) }),
        h(NButton, { size: 'tiny', disabled: busy.value, onClick: () => repair(row, 'relink') }, { default: () => '关联原书' }),
        row.format === 'txt' && h(NButton, { size: 'tiny', disabled: busy.value, onClick: () => rebuild(row) }, { default: () => '重建目录' }),
        h(NButton, { size: 'tiny', text: true, type: 'error', onClick: () => confirmDelete(row.id) },
          { icon: () => h(NIcon, null, { default: () => h(TrashOutline) }) }),
      ])
    },
  },
]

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
