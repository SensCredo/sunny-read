import { onMounted, onUnmounted } from 'vue'
import type { Ref } from 'vue'

interface KeyboardAction {
  key: string
  ctrlKey?: boolean
  shiftKey?: boolean
  altKey?: boolean
  handler: () => void
  description: string
}

export function useReaderKeyboard(actions: Ref<KeyboardAction[]>) {
  function handleKeydown(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.isComposing) return
    if (e.key !== 'Escape' && e.target instanceof HTMLElement &&
      (e.target.isContentEditable || e.target.closest('input, textarea, select, [role="slider"], [role="textbox"], [role="combobox"]'))) return
    for (const action of actions.value) {
      // 未声明修饰键的动作要求事件必须"裸"按下，避免被 Ctrl/Alt/Win 组合误触
      const ctrlMatch = action.ctrlKey === undefined
        ? !e.ctrlKey && !e.metaKey
        : action.ctrlKey === e.ctrlKey || action.ctrlKey === e.metaKey
      const altMatch = (action.altKey ?? false) === e.altKey
      const shiftMatch = (action.shiftKey ?? false) === e.shiftKey
      if (e.key === action.key && ctrlMatch && altMatch && shiftMatch) {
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
