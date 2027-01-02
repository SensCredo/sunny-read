<template>
  <div class="bookmark-list">
    <div
      v-if="loading"
      class="center-hint"
    >
      {{ t('common.loading') }}
    </div>
    <div
      v-else-if="bookmarks.length === 0"
      class="center-hint"
    >
      {{ t('bookmarks.empty') }}
    </div>
    <div
      v-for="bm in bookmarks"
      :key="bm.id"
      class="bookmark-item"
      role="button"
      tabindex="0"
      @keydown.enter.self.prevent="$emit('go-to', bm)"
      @keydown.space.self.prevent="$emit('go-to', bm)"
      @click="$emit('go-to', bm)"
    >
      <div class="bm-header">
        <n-icon
          size="16"
          color="var(--app-primary)"
        >
          <Bookmark />
        </n-icon>
        <span class="bm-title">{{ bm.title || t('bookmarks.unnamed') }}</span>
      </div>
      <div
        v-if="bm.note"
        class="bm-note"
      >
        {{ bm.note }}
      </div>
      <div class="bm-footer">
        <span class="bm-date">{{ formatDate(bm.createdAt) }}</span>
        <div class="bm-actions">
          <n-button
            text
            size="tiny"
            @click.stop="$emit('edit', bm)"
          >
            {{ t('common.edit') }}
          </n-button>
          <n-popconfirm @positive-click="$emit('delete', bm.id)">
            <template #trigger>
              <n-button
                text
                size="tiny"
                type="error"
                @click.stop
              >
                {{ t('common.delete') }}
              </n-button>
            </template>
            {{ t('bookmarks.deleteConfirm') }}
          </n-popconfirm>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Bookmark } from '@vicons/ionicons5'
import { parseDbDate } from '@/utils/date'
import type { Bookmark as BookmarkType } from '@/types'

const { t, locale } = useI18n()

defineProps<{ bookmarks: BookmarkType[]; loading?: boolean }>()
defineEmits<{
  'go-to': [bookmark: BookmarkType]
  edit: [bookmark: BookmarkType]
  delete: [id: string]
}>()

function formatDate(d: string): string {
  const date = parseDbDate(d)
  return date
    ? date.toLocaleString(locale.value, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : ''
}
</script>

<style scoped>
.bookmark-list { display: flex; flex-direction: column; gap: 8px; }
.center-hint { text-align: center; padding: 48px 0; color: var(--app-text-secondary); font-size: 14px; }
.bookmark-item { padding: 12px; border-radius: 8px; cursor: pointer; border-bottom: 1px solid var(--app-border); }
.bookmark-item:hover { background: var(--app-sidebar-hover); }
.bm-header { display: flex; align-items: center; gap: 8px; }
.bm-title { font-size: 14px; font-weight: 500; }
.bm-note { margin-top: 6px; font-size: 13px; color: var(--app-text-secondary); padding-left: 24px; }
.bm-footer { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; padding-left: 24px; }
.bm-date { font-size: 12px; color: var(--app-text-secondary); }
.bm-actions { display: flex; gap: 4px; }
</style>
