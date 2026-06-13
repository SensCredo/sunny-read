import { ref, onMounted, onUnmounted } from 'vue'

export function useWindowFocus() {
  const isFocused = ref(true)

  function onFocus(): void {
    isFocused.value = true
  }

  function onBlur(): void {
    isFocused.value = false
  }

  function onVisibilityChange(): void {
    isFocused.value = document.visibilityState === 'visible'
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
