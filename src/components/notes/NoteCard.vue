<template>
  <div class="note-card">
    <div
      class="highlight-text"
      :style="{ borderLeftColor: highlight.color }"
    >
      {{ highlight.text }}
    </div>
    <div
      v-if="highlight.note"
      class="note-annotation"
    >
      <n-icon size="14">
        <PencilOutline />
      </n-icon>
      <span>{{ highlight.note }}</span>
    </div>
    <div class="note-meta">
      <span class="meta-date">{{ formatDate(highlight.createdAt) }}</span>
      <div class="meta-actions">
        <router-link
          v-if="highlight.chapterId"
          :to="{ path: '/reader/' + highlight.bookId, query: { chapter: highlight.chapterId, note: highlight.id } }"
        >
          {{ tr('ui.source') }}
        </router-link>
        <n-button
          text
          size="tiny"
          @click="$emit('edit', highlight)"
        >
          {{ tr('common.edit') }}
        </n-button>
        <n-popconfirm @positive-click="$emit('delete', highlight.id)">
          <template #trigger>
            <n-button
              text
              size="tiny"
              type="error"
            >
              {{ tr('common.delete') }}
            </n-button>
          </template>
          {{ tr('ui.deleteNote') }}
        </n-popconfirm>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import i18n, { tr } from '@/i18n'
import { PencilOutline } from '@vicons/ionicons5'
import type { Highlight } from '@/types'
import { parseDbDate } from '@/utils/date'

defineProps<{ highlight: Highlight }>()
defineEmits<{ edit: [highlight: Highlight]; delete: [id: string] }>()

function formatDate(d: string): string {
  return parseDbDate(d)?.toLocaleString(i18n.global.locale.value, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) ?? ''
}
</script>

<style scoped>
.note-card {
  background: var(--app-card-bg);
  border-radius: 10px;
  padding: 14px;
  box-shadow: var(--app-card-shadow);
}
.highlight-text {
  border-left: 3px solid #ffeb3b;
  padding: 6px 12px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--app-text);
  background: rgba(0,0,0,0.02);
  border-radius: 0 6px 6px 0;
}
.note-annotation {
  margin-top: 10px;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 13px;
  color: var(--app-text-secondary);
  padding: 4px 0;
}
.note-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 8px;
}
.meta-date { font-size: 12px; color: var(--app-text-secondary); }
.meta-actions { display: flex; gap: 4px; }
</style>
