import { useMessage } from 'naive-ui'
import { useI18n } from 'vue-i18n'
import { useReaderStore } from '@/stores/readerStore'
import { useBookmarkStore } from '@/stores/bookmarkStore'

// 一键添加书签：面板按钮、工具栏按钮、Ctrl+D 快捷键共用
export function useQuickBookmark() {
  const message = useMessage()
  const { t } = useI18n()
  const readerStore = useReaderStore()
  const bookmarkStore = useBookmarkStore()

  async function quickAddBookmark(): Promise<void> {
    if (!readerStore.currentBook || !readerStore.currentChapter || readerStore.isLoading) return
    const chapter = readerStore.currentChapter
    const result = await bookmarkStore.addBookmark({
      bookId: readerStore.currentBook.id,
      chapterId: chapter?.id || null,
      position: readerStore.position.cfi || 'frac:0.00000',
      title: chapter?.title || '',
      note: '',
    })
    if (result.created) message.success(t('bookmarks.added'))
    else if (result.bookmark) message.warning(t('bookmarks.duplicate'))
    else message.error(t('bookmarks.addFailed'))
  }

  return { quickAddBookmark }
}
