<template>
  <n-modal
    :show="show"
    @update:show="$emit('update:show', $event)"
    title="编辑书签"
    style="width: 400px"
  >
    <div class="edit-dialog">
      <n-input
        v-model:value="editTitle"
        placeholder="书签标题"
        class="edit-field"
      />
      <n-input
        v-model:value="editNote"
        type="textarea"
        placeholder="添加备注..."
        :rows="3"
        class="edit-field"
      />
      <div class="edit-actions">
        <n-button @click="$emit('update:show', false)">取消</n-button>
        <n-button type="primary" @click="save">保存</n-button>
      </div>
    </div>
  </n-modal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import type { Bookmark } from '@/types'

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

watch(() => props.bookmark, (bm) => {
  if (bm) {
    editTitle.value = bm.title
    editNote.value = bm.note
  }
}, { immediate: true })

function save(): void {
  emit('save', editTitle.value, editNote.value)
  emit('update:show', false)
}
</script>

<style scoped>
.edit-dialog { display: flex; flex-direction: column; gap: 12px; }
.edit-field { width: 100%; }
.edit-actions { display: flex; justify-content: flex-end; gap: 8px; }
</style>
