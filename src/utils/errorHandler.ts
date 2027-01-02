import { tr } from '@/i18n'
import type { App } from 'vue'
import { useNotification } from 'naive-ui'

export function setupErrorHandler(app: App): void {
  app.config.errorHandler = (err, _instance, info) => {
    console.error('Global error:', err, info)

    try {
      const notification = useNotification()
      notification.error({
        title: tr('ui.error'),
        content: err instanceof Error ? err.message : String(err),
        duration: 5000,
      })
    } catch {
      // Notification may not be available during initial render
    }
  }

  // Handle unhandled promise rejections
  window.addEventListener('unhandledrejection', (event) => {
    console.error('Unhandled rejection:', event.reason)
    event.preventDefault()
  })
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  return tr('ui.unknown')
}
