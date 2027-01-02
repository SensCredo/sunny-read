<template>
  <n-modal
    :show="show"
    :title="t('bookshelf.importBook')"
    preset="card"
    style="width:min(600px,94vw)"
    @update:show="emit('update:show', $event)"
  >
    <div
      class="import-dialog"
      @drop.stop.prevent="drop"
      @dragover.prevent
    >
      <n-space>
        <n-button
          type="primary"
          :disabled="store.importing"
          @click="pick(false)"
        >
          {{ t('bookshelf.selectFile') }}
        </n-button>
        <n-button
          :disabled="store.importing"
          @click="pick(true)"
        >
          {{ t('bookshelf.selectFolder') }}
        </n-button>
        <n-button
          v-if="store.importing"
          :disabled="store.cancelled"
          @click="store.cancelImport()"
        >
          {{ t('common.cancel') }}
        </n-button>
        <n-button
          v-else-if="retryable"
          @click="error = ''; store.retryImports()"
        >
          {{ t('batch.retry') }}
        </n-button>
      </n-space>
      <div class="drop-zone">
        {{ t('bookshelf.dragHint') }} · EPUB / TXT / MD / AZW3
      </div>
      <n-alert
        v-if="error"
        type="error"
      >
        {{ error }}
      </n-alert>
      <div
        v-if="store.scanning || store.results.length"
        role="status"
      >
        {{ store.cancelled && store.importing ? t('batch.stopped') : store.scanning ? t('batch.scanning') : t('batch.summary', [store.summary.done, store.summary.failed]) }}
        <span v-if="store.cancelled && !store.importing"> · {{ t('batch.cancelled') }}</span>
        <n-progress
          v-if="store.importing"
          :percentage="Math.round(100 * store.importProgress.current / Math.max(1,store.importProgress.total))"
        />
      </div>
      <ol
        v-if="store.results.length"
        class="items"
      >
        <li
          v-for="item in visible"
          :key="item.path"
        >
          <span>{{ item.path }}</span>
          <n-tag :type="item.state === 'failed' ? 'error' : item.state === 'done' ? 'success' : 'default'">
            {{ t('batch.' + item.state) }}
          </n-tag>
          <small v-if="item.error">{{ item.error }}</small>
        </li>
      </ol>
      <n-pagination
        v-if="store.results.length > 20"
        v-model:page="page"
        :page-size="20"
        :item-count="store.results.length"
      />
    </div>
  </n-modal>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { listen } from '@tauri-apps/api/event'
import { open } from '@tauri-apps/plugin-dialog'
import { useBookStore } from '@/stores/bookStore'
defineProps<{ show: boolean }>()
const emit = defineEmits<{ 'update:show': [value: boolean] }>()
const { t } = useI18n()
const store = useBookStore()
const page = ref(1)
const error = ref('')
const visible = computed(() => store.results.slice((page.value - 1) * 20, page.value * 20))
const retryable = computed(() => store.results.some(r => r.state === 'failed' || r.state === 'cancelled'))
watch(() => store.results, () => { page.value = 1 })
function start(paths: string[]) {
  if (!paths.length) return
  emit('update:show', true)
  if (store.importing) { error.value = t('batch.busy'); return }
  error.value = ''
  void store.importBatch(paths)
}
async function pick(folder: boolean) {
  try {
    const choice = folder ? await open({ directory: true, recursive: true }) :
      await open({ multiple: true, filters: [{ name: t('bookshelf.allBooks'), extensions: ['epub','md','markdown','azw3','txt'] }] })
    if (choice) start(Array.isArray(choice) ? choice : [choice])
  } catch (e) { error.value = String(e) }
}
function drop(e: DragEvent) {
  const paths = Array.from(e.dataTransfer?.files ?? []).map(f => (f as File & { path?: string }).path).filter((p): p is string => !!p)
  start(paths)
}
let disposed = false
let off: (() => void) | undefined
onMounted(async () => {
  try {
    off = await listen<{paths:string[]}>('tauri://drag-drop', e => { if (!disposed) start(e.payload.paths) })
    if (disposed) off()
  } catch { error.value = t('batch.noDrop') }
})
onUnmounted(() => { disposed = true; off?.() })
</script>
<style scoped>
.import-dialog { display: grid; gap: 12px; max-height: 72vh; overflow: auto; }
.drop-zone { border: 1px dashed var(--app-border); border-radius: 8px; text-align: center; padding: 16px; }
.items { overflow-y: auto; max-height: 32vh; min-height: 86px; }
li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; padding: 8px; border-bottom: 1px solid var(--app-border); overflow-wrap: anywhere; }
small { grid-column: 1/-1; color: var(--app-error); }
</style>
