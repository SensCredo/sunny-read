<template>
  <n-modal
    :show="show"
    :title="title"
    :type="type"
    @update:show="$emit('update:show', $event)"
    @positive-click="$emit('confirm')"
    @negative-click="$emit('cancel')"
  >
    <p>{{ message }}</p>
  </n-modal>
</template>

<script setup lang="ts">
defineProps<{
  show: boolean
  title: string
  message: string
  type?: 'info' | 'warning' | 'error'
}>()

defineEmits<{
  'update:show': [value: boolean]
  confirm: []
  cancel: []
}>()
</script>
