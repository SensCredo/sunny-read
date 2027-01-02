<template>
  <n-modal
    :show="show"
    :title="t('bookmarks.edit')"
    preset="card"
    style="width: 400px"
    @update:show="$emit('update:show', $event)"
  >
    <div class="edit-dialog">
      <n-input
        v-model:value="editTitle"
        :placeholder="t('bookmarks.titlePlaceholder')"
        class="edit-field"
      />
      <n-input
        v-model:value="editNote"
        type="textarea"
        :placeholder="t('bookmarks.notePlaceholder')"
        :rows="3"
        class="edit-field"
      />
      <div class="edit-actions">
        <n-button @click="$emit('update:show', false)">
          {{ t('common.cancel') }}
        </n-button>
        <n-button
          type="primary"
          @click="save"
        >
          {{ t('common.save') }}
        </n-button>
      </div>
    </div>
  </n-modal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Bookmark } from '@/types'

const { t } = useI18n()

const props = defineProps<{
  show: boolean
  bookmark: Bookmark | null
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  save: [title: string, note: string]
}>()

const editTitle = ref('')
const editNote = ref('')

watch([() => props.bookmark, () => props.show], ([bm, show]) => {
  if (bm && show) {
    editTitle.value = bm.title
    editNote.value = bm.note
  }
}, { immediate: true })

function save(): void {
  emit('save', editTitle.value, editNote.value)

}
</script>

<style scoped>
.edit-dialog { display: flex; flex-direction: column; gap: 12px; }
.edit-field { width: 100%; }
.edit-actions { display: flex; justify-content: flex-end; gap: 8px; }
</style>
