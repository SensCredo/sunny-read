import { onMounted, onUnmounted } from 'vue'
import type { Ref } from 'vue'

interface KeyboardAction {
  key: string
  ctrlKey?: boolean
  shiftKey?: boolean
  handler: () => void
  description: string
}

export function useReaderKeyboard(actions: Ref<KeyboardAction[]>) {
  function handleKeydown(e: KeyboardEvent): void {
    for (const action of actions.value) {
      const ctrlMatch = action.ctrlKey === undefined || action.ctrlKey === e.ctrlKey || action.ctrlKey === e.metaKey
      const shiftMatch = action.shiftKey === undefined || action.shiftKey === e.shiftKey
      if (e.key === action.key && ctrlMatch && shiftMatch) {
        e.preventDefault()
        action.handler()
        return
      }
    }
  }

  onMounted(() => {
    window.addEventListener('keydown', handleKeydown)
  })

  onUnmounted(() => {
    window.removeEventListener('keydown', handleKeydown)
  })
}
