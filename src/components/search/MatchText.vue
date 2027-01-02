<template>
  <span>
    <template
      v-for="(part, i) in parts"
      :key="i"
    >
      <mark v-if="i % 2">{{ part }}</mark>
      <template v-else>{{ part }}</template>
    </template>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ text: string; query: string }>()
const parts = computed(() => {
  const q = props.query.trim().replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')
  return q ? props.text.split(new RegExp('(' + q + ')', 'giu')) : [props.text]
})
</script>
