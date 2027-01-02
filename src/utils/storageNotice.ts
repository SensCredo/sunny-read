import { tr } from '@/i18n'
import { ref, shallowRef } from 'vue'
export const problem = ref('')
export const retry = shallowRef<() => void>()
export function report(action: string, error: unknown, again?: () => void) {
  problem.value = action + tr('ui.storage') + String(error)
  retry.value = again && (() => { problem.value = ''; again() })
}
