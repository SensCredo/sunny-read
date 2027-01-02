import { tr } from '@/i18n'
import { useDialog, useMessage } from 'naive-ui'
import { useBookStore } from '@/stores/bookStore'

export function useDeleteBook() {
  const dialog = useDialog()
  const message = useMessage()
  const books = useBookStore()
  return (id: string, onDeleted?: () => void) => {
    const book = books.getBookById(id)
    if (!book) return
    dialog.warning({
      title: tr('ui.removeBook'),
      content: tr('ui.removeHint', [book.title]),
      positiveText: tr('common.delete'),
      negativeText: tr('common.cancel'),
      async onPositiveClick() {
        try {
          await books.deleteBook(id)
          onDeleted?.()
        } catch {
          message.error(tr('ui.removeError'))
          return false
        }
      },
    })
  }
}
