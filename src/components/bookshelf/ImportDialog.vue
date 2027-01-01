<template>
  <n-modal
    :show="show"
    @update:show="$emit('update:show', $event)"
    title="导入书籍"
    preset="card"
    style="width: 520px"
  >
    <div class="import-dialog">
      <n-tabs type="segment" animated>
        <n-tab-pane name="file" tab="选择文件">
          <div class="import-section">
            <n-button size="large" block @click="openFileDialog" :loading="importing">
              <template #icon><n-icon><FolderOpenOutline /></n-icon></template>
              选择文件
            </n-button>
            <p class="hint">支持 EPUB, TXT, MD, AZW3 格式</p>
          </div>
        </n-tab-pane>
        <n-tab-pane name="folder" tab="批量导入">
          <div class="import-section">
            <n-button size="large" block @click="openFolderDialog" :loading="importing">
              <template #icon><n-icon><FolderOutline /></n-icon></template>
              选择文件夹
            </n-button>
            <p class="hint">将导入文件夹中所有支持的电子书</p>
          </div>
        </n-tab-pane>
      </n-tabs>

      <div
        class="drop-zone"
        :class="{ 'drop-active': isDragging }"
        @dragenter.prevent="isDragging = true"
        @dragover.prevent="isDragging = true"
        @dragleave.prevent="isDragging = false"
        @drop.prevent="handleDrop"
      >
        <n-icon size="36" color="#4a90d9">
          <CloudUploadOutline />
        </n-icon>
        <p>拖拽文件到此处导入</p>
      </div>

      <div v-if="importing" class="import-progress">
        <n-progress
          type="line"
          :percentage="Math.round((bookStore.importProgress.current / Math.max(1, bookStore.importProgress.total)) * 100)"
        />
        <p class="progress-text">{{ bookStore.importProgress.current }} / {{ bookStore.importProgress.total }}</p>
      </div>

      <div v-if="lastError" class="import-error">
        <n-alert type="error" closable @close="lastError = ''">
          {{ lastError }}
        </n-alert>
      </div>
    </div>
  </n-modal>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { open } from '@tauri-apps/plugin-dialog'
import { useNotification } from 'naive-ui'
import { FolderOpenOutline, FolderOutline, CloudUploadOutline } from '@vicons/ionicons5'
import { useBookStore } from '@/stores/bookStore'

defineProps<{ show: boolean }>()
const emit = defineEmits<{ 'update:show': [value: boolean] }>()

const bookStore = useBookStore()
const notification = useNotification()
const isDragging = ref(false)
const importing = ref(false)
const lastError = ref('')

async function openFileDialog(): Promise<void> {
  try {
    const selected = await open({
      multiple: true,
      filters: [{ name: '电子书', extensions: ['epub', 'txt', 'md', 'markdown', 'azw3'] }],
    })
    if (selected) {
      const paths = (Array.isArray(selected) ? selected : [selected])
        .map(p => typeof p === 'string' ? p : (p as { path: string }).path)
      importing.value = true
      lastError.value = ''

      const count = await bookStore.importBatch(paths)
      if (count > 0) {
        notification.success({ title: '导入完成', description: `成功导入 ${count} 本书`, duration: 3000 })
        emit('update:show', false)
      } else {
        lastError.value = bookStore.lastImportError || '导入失败，请检查文件格式是否正确'
      }
    }
  } catch (e) {
    lastError.value = '导入出错: ' + String(e)
  } finally {
    importing.value = false
  }
}

async function openFolderDialog(): Promise<void> {
  try {
    const selected = await open({ directory: true, multiple: false })
    if (selected) {
      const folderPath = typeof selected === 'string' ? selected : (selected as { path: string }).path
      importing.value = true
      lastError.value = ''
      const { invoke } = await import('@tauri-apps/api/core')
      const metadataList = await invoke<Array<{ file_path: string; format: string }>>('parse_folder', { folderPath })
      if (!metadataList?.length) {
        lastError.value = '该目录中没有可导入的电子书'
        return
      }
      const count = await bookStore.importBatch(metadataList.map(item => item.file_path))
      if (count < metadataList.length) {
        lastError.value = `成功导入 ${count} 本，未导入 ${metadataList.length - count} 本。最后一条错误：${bookStore.lastImportError}`
        return
      }
      notification.success({ title: '批量导入完成', description: `成功导入 ${count} 本书`, duration: 3000 })
      emit('update:show', false)
    }
  } catch (e) {
    lastError.value = '批量导入出错: ' + String(e)
  } finally {
    importing.value = false
  }
}

async function handleDrop(event: DragEvent): Promise<void> {
  isDragging.value = false
  if (!event.dataTransfer?.files.length) return
  const paths: string[] = []
  for (let i = 0; i < event.dataTransfer.files.length; i++) {
    const f = event.dataTransfer.files[i] as File & { path?: string }
    if (f.path) paths.push(f.path)
  }
  if (paths.length) {
    importing.value = true
    lastError.value = ''
    const count = await bookStore.importBatch(paths)
    if (count > 0) {
      notification.success({ title: '导入完成', description: `成功导入 ${count} 本书`, duration: 3000 })
    } else {
      lastError.value = bookStore.lastImportError || '导入失败，请检查文件格式是否正确'
    }
    importing.value = false
  }
}
</script>

<style scoped>
.import-dialog {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.import-section {
  padding: 24px 0;
  text-align: center;
}

.hint {
  margin-top: 12px;
  font-size: 13px;
  color: #999;
}

.drop-zone {
  border: 2px dashed #d9d9d9;
  border-radius: 12px;
  padding: 32px;
  text-align: center;
  transition: all 0.2s;
  cursor: pointer;
  background: rgba(0, 0, 0, 0.02);
}

.drop-zone:hover,
.drop-zone.drop-active {
  border-color: #4a90d9;
  background: rgba(74, 144, 217, 0.06);
}

.drop-zone p {
  margin-top: 12px;
  font-size: 14px;
  color: #999;
}

.import-progress {
  text-align: center;
}

.progress-text {
  margin-top: 8px;
  font-size: 13px;
  color: #999;
}

.import-error {
  margin-top: 0;
}
</style>
