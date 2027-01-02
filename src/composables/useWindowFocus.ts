import { ref, onMounted, onUnmounted } from 'vue'

export function useWindowFocus() {
  const isFocused = ref(document.hasFocus() && !document.hidden)

  function onFocus(): void {
    isFocused.value = !document.hidden
  }

  function onBlur(): void {
    // 正文 iframe 接收焦点时父窗口也会触发 blur。
    queueMicrotask(() => { isFocused.value = document.hasFocus() && !document.hidden })
  }

  function onVisibilityChange(): void {
    isFocused.value = document.hasFocus() && !document.hidden
  }

  onMounted(() => {
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVisibilityChange)
  })

  onUnmounted(() => {
    window.removeEventListener('focus', onFocus)
    window.removeEventListener('blur', onBlur)
    document.removeEventListener('visibilitychange', onVisibilityChange)
  })

  return { isFocused }
}
