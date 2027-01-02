import { ref, shallowRef } from 'vue'
export const problem = ref('')
export const retry = shallowRef<() => void>()
export function report(action: string, error: unknown, again?: () => void) {
  problem.value = action + '，请检查书库权限和可用空间。' + String(error)
  retry.value = again && (() => { problem.value = ''; again() })
}
