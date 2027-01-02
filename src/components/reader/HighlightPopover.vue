<template>
  <transition name="fade">
    <div
      v-if="visible"
      class="highlight-popover"
      :style="{ top: y + 'px', left: x + 'px' }"
      @mousedown.prevent
    >
      <div class="color-chips">
        <button
          v-for="c in colors"
          :key="c.value"
          type="button"
          :aria-label="tr('ui.highlight') + ' ' + c.value"
          class="color-chip"
          :class="{ active: selectedColor === c.value }"
          :style="{ background: c.hex }"
          @click="selectColor(c.value)"
        />
      </div>
      <div class="actions">
        <n-button
          size="tiny"
          text
          @click="$emit('add-note')"
        >
          {{ tr('notes.addNote') }}
        </n-button>
        <n-button
          size="tiny"
          text
          @click="$emit('copy')"
        >
          {{ tr('notes.copy') }}
        </n-button>
      </div>
    </div>
  </transition>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { ref } from 'vue'

defineProps<{
  visible: boolean
  x: number
  y: number
}>()

const emit = defineEmits<{
  'add-note': []
  copy: []
  selectColor: [color: string]
}>()

const selectedColor = ref('#ffff00')

const colors = [
  { value: '#ffff00', hex: '#ffff00' },
  { value: '#90caf9', hex: '#90caf9' },
  { value: '#a5d6a7', hex: '#a5d6a7' },
  { value: '#ef9a9a', hex: '#ef9a9a' },
  { value: '#ffcc80', hex: '#ffcc80' },
]

function selectColor(color: string): void {
  selectedColor.value = color
  emit('selectColor', color)
}
</script>

<style scoped>
.highlight-popover {
  position: fixed;
  z-index: 1000;
  background: var(--app-card-bg);
  border: 1px solid var(--app-border);
  border-radius: 10px;
  padding: 8px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  display: flex;
  align-items: center;
  gap: 8px;
  transform: translate(-50%, -120%);
}

.color-chips {
  display: flex;
  gap: 4px;
}

.color-chip {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  cursor: pointer;
  border: 2px solid transparent;
  transition: border-color 0.15s, transform 0.15s;
}

.color-chip:hover {
  transform: scale(1.15);
}

.color-chip.active {
  border-color: var(--app-primary);
}

.actions {
  display: flex;
  gap: 4px;
}
</style>
