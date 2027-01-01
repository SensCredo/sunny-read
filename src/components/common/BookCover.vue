<template>
  <div class="book-cover" :class="sizeClass">
    <img
      v-if="book.coverPath && !imgError"
      :src="book.coverPath"
      :alt="book.title"
      class="cover-image"
      @error="imgError = true"
    />
    <div v-else class="cover-placeholder">
      <span class="placeholder-text">{{ firstChar }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import type { Book } from '@/types'

const props = defineProps<{
  book: Book
  size?: 'small' | 'medium' | 'large'
}>()

const imgError = ref(false)

const firstChar = computed(() => {
  if (!props.book.title) return '?'
  return props.book.title.charAt(0).toUpperCase()
})

const sizeClass = computed(() => `cover-${props.size || 'medium'}`)
</script>

<style scoped>
.book-cover {
  border-radius: 6px;
  overflow: hidden;
  flex-shrink: 0;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}

.cover-small { width: 40px; height: 56px; }
.cover-medium { width: 140px; height: 200px; }
.cover-large { width: 120px; height: 170px; }

.cover-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #4a90d9, #7c5cbf);
}

.placeholder-text {
  font-size: 28px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.8);
}
</style>
