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

const menuOptions = [
  { label: '开始阅读', key: 'open', icon: renderIcon(EyeOutline) },
  { label: '查看详情', key: 'edit', icon: renderIcon(PencilOutline) },
  { type: 'divider' as const, key: 'd1' },
  { label: '标记为已读', key: 'mark-finished', icon: renderIcon(CheckmarkCircleOutline) },
  { label: '标记为未读', key: 'mark-unread', icon: renderIcon(StarOutline) },
  { type: 'divider' as const, key: 'd2' },
  { label: '删除', key: 'delete', icon: renderIcon(TrashOutline) },
]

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
