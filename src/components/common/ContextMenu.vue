<template>
  <n-dropdown
    :show="show"
    :x="x"
    :y="y"
    placement="bottom-start"
    trigger="manual"
    :options="menuOptions"
    @select="handleSelect"
    @clickoutside="$emit('close')"
  />
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { computed } from 'vue'
import { h } from 'vue'
import { NIcon } from 'naive-ui'
import {
  EyeOutline, PencilOutline, StarOutline,
  TrashOutline, CheckmarkCircleOutline,
} from '@vicons/ionicons5'
import type { Book } from '@/types'

const props = defineProps<{
  show: boolean
  x: number
  y: number
  book: Book
}>()

const emit = defineEmits<{
  close: []
  open: [bookId: string]
  edit: [bookId: string]
  delete: [bookId: string]
  statusChange: [bookId: string, status: string]
}>()

function renderIcon(icon: typeof EyeOutline) {
  return () => h(NIcon, null, { default: () => h(icon) })
}

const menuOptions = computed(() => [
  { label: tr('ui.open'), key: 'open', icon: renderIcon(EyeOutline) },
  { label: tr('ui.details'), key: 'edit', icon: renderIcon(PencilOutline) },
  { type: 'divider' as const, key: 'd1' },
  { label: tr('ui.markRead'), key: 'mark-finished', icon: renderIcon(CheckmarkCircleOutline) },
  { label: tr('ui.markUnread'), key: 'mark-unread', icon: renderIcon(StarOutline) },
  { type: 'divider' as const, key: 'd2' },
  { label: tr('common.delete'), key: 'delete', icon: renderIcon(TrashOutline) },
])

function handleSelect(key: string): void {
  switch (key) {
    case 'open':
      emit('open', props.book.id)
      break
    case 'edit':
      emit('edit', props.book.id)
      break
    case 'mark-finished':
      emit('statusChange', props.book.id, 'finished')
      break
    case 'mark-unread':
      emit('statusChange', props.book.id, 'unread')
      break
    case 'delete':
      emit('delete', props.book.id)
      break
  }
}
</script>
