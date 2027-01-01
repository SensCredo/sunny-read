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
      title: '从书库删除书籍？',
      content: '《' + book.title + '》的书签、笔记、进度和阅读统计也将被删除，无法恢复。原文件会保留。',
      positiveText: '删除',
      negativeText: '取消',
      async onPositiveClick() {
        try {
          await books.deleteBook(id)
          onDeleted?.()
        } catch {
          message.error('删除失败，请稍后重试')
          return false
        }
      },
    })
  }
}
