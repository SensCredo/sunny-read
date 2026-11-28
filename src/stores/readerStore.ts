import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import type { Book, TocEntry, ReadingPosition, ReaderSettings, ChapterContent } from '@/types'
import { getDb } from '@/db'
import * as chapterQueries from '@/db/queries/chapters'
import * as readingQueries from '@/db/queries/reading'
import { useSettingsStore } from './settingsStore'

export const useReaderStore = defineStore('reader', () => {
  const currentBook = ref<Book | null>(null)
  const toc = ref<TocEntry[]>([])
  const currentChapter = ref<TocEntry | null>(null)
  const position = ref<ReadingPosition>({ bookId: '', chapterId: null, cfi: null, characterOffset: 0, percentage: 0 })
  const settings = ref<ReaderSettings>({ fontFamily: 'system', fontSize: 18, lineHeight: 1.8, marginHorizontal: 20, marginVertical: 16, theme: 'light', readingMode: 'scroll', columnCount: 1, pageAnimation: 'flip' })
  const content = ref('')
  const isLoading = ref(false)
  const isReaderOpen = ref(false)
  const sidebarOpen = ref(false)
  const sidebarTab = ref<'toc' | 'search' | 'bookmarks'>('toc')
  // 进度条点击跳转：目标章节内的比例；跨章由内容 watch 消费，同章由 seekTick 通知
  const seekFrac = ref<number | null>(null)
  const seekTick = ref(0)
  let saveTimer: ReturnType<typeof setTimeout> | null = null

  const flatToc = computed(() => {
    const result: TocEntry[] = []
    function flatten(items: TocEntry[]) { for (const item of items) { result.push(item); if (item.children) flatten(item.children) } }
    flatten(toc.value)
    return result
  })
  const currentChapterIndex = computed(() => {
    if (!currentChapter.value || !flatToc.value.length) return -1
    return flatToc.value.findIndex(c => c.id === currentChapter.value!.id)
  })
  const hasNextChapter = computed(() => currentChapterIndex.value >= 0 && currentChapterIndex.value < flatToc.value.length - 1)
  const hasPrevChapter = computed(() => currentChapterIndex.value > 0)

  // ---- Settings persistence ----
  async function saveReaderSettings(): Promise<void> {
    try {
      const db = await getDb()
      const { setSetting } = await import('@/db/queries/settings')
      await setSetting(db, 'reader_settings', JSON.stringify(settings.value))
    } catch { /* best-effort */ }
  }

  async function loadReaderSettings(): Promise<void> {
    try {
      const db = await getDb()
      const { getSetting } = await import('@/db/queries/settings')
      const raw = await getSetting(db, 'reader_settings')
      if (raw) {
        const saved = JSON.parse(raw) as Partial<ReaderSettings>
        settings.value = { ...settings.value, ...saved }
      }
    } catch { /* use defaults */ }
  }

  function updateSettings(partial: Partial<ReaderSettings>): void {
    // When switching to scroll mode, always force single column
    if (partial.readingMode === 'scroll' && (partial.columnCount === undefined || settings.value.columnCount === 2)) {
      partial.columnCount = 1
    }
    settings.value = { ...settings.value, ...partial }
    saveReaderSettings()
  }

  // ---- Book lifecycle ----
  // target：外部跳转目标（如书签），优先于上次阅读进度恢复
  async function openBook(bookId: string, target?: { chapterId: string | null; frac: number | null }): Promise<void> {
    isReaderOpen.value = true; isLoading.value = true
    try {
      const db = await getDb()
      const bookRow = await import('@/db/queries/books').then(m => m.getBookById(db, bookId))
      if (!bookRow) throw new Error('Book not found')
      currentBook.value = bookRow

      let chapters = await chapterQueries.getChaptersByBookId(db, bookId)
      chapters = await refreshLegacyChaptersIfNeeded(db, bookRow, chapters)
      toc.value = buildTocTree(chapters)

      const progress = await readingQueries.getProgress(db, bookId)
      position.value = progress || { bookId, chapterId: null, cfi: null, characterOffset: 0, percentage: 0 }

      // Load app defaults first, then overlay persisted reader settings
      const settingsStore = useSettingsStore()
      await settingsStore.loadSettings()
      settings.value = {
        fontFamily: settingsStore.settings.defaultFontFamily,
        fontSize: settingsStore.settings.defaultFontSize,
        lineHeight: settingsStore.settings.defaultLineHeight,
        marginHorizontal: 20, marginVertical: 16,
        theme: settingsStore.settings.defaultReaderTheme,
        readingMode: settingsStore.settings.defaultReadingMode,
        columnCount: 1,
        pageAnimation: 'flip',
      }
      await loadReaderSettings()
      // 滚动模式只有单栏有意义，清理持久化的脏状态
      if (settings.value.readingMode === 'scroll') settings.value.columnCount = 1

      const targetChapter = target?.chapterId ? chapters.find(c => c.id === target.chapterId) : undefined
      const t = targetChapter ?? findChapterForPosition(chapters, progress)
      if (t) {
        // 初次渲染时 resolveInitialFrac 优先消费 seekFrac，渲染器据此恢复章节内位置
        if (targetChapter && target?.frac != null) seekFrac.value = target.frac
        await loadChapterContent(t)
      } else if (flatToc.value.length > 0) await loadChapterContent(flatToc.value[0])
    } finally { isLoading.value = false }
  }

  async function closeBook(): Promise<void> {
    await flushProgress()
    isReaderOpen.value = false
    currentBook.value = null; toc.value = []; currentChapter.value = null; content.value = ''; sidebarOpen.value = false
  }

  async function loadChapterContent(chapter: TocEntry): Promise<void> {
    if (!currentBook.value) return
    isLoading.value = true
    try {
      const result = await invoke<ChapterContent>('read_chapter', { filePath: currentBook.value.filePath, format: currentBook.value.format, href: chapter.href })
      currentChapter.value = chapter
      content.value = result.content
      const idx = flatToc.value.findIndex(c => c.id === chapter.id)
      // 重新打开同一章（如退出后再进入）时保留章节内已保存的位置；跨章导航才归零
      const sameChapter = position.value.chapterId === chapter.id
      position.value = {
        bookId: currentBook.value.id,
        chapterId: chapter.id,
        cfi: sameChapter ? position.value.cfi : null,
        characterOffset: sameChapter ? position.value.characterOffset : 0,
        percentage: flatToc.value.length > 0 && idx >= 0 ? idx / flatToc.value.length : 0,
      }
    } finally { isLoading.value = false }
  }

  async function navigateNext() { if (hasNextChapter.value) await loadChapterContent(flatToc.value[currentChapterIndex.value + 1]) }
  async function navigatePrev() { if (hasPrevChapter.value) await loadChapterContent(flatToc.value[currentChapterIndex.value - 1]) }

  function setPosition(pos: Partial<ReadingPosition>) { position.value = { ...position.value, ...pos }; scheduleProgressSave() }

  // 进度条点击跳转：整书比例 → 目标章节 + 章节内比例
  async function seekToRatio(ratio: number): Promise<void> {
    const list = flatToc.value
    if (!list.length) return
    const clamped = Math.min(0.999, Math.max(0, ratio))
    const idx = Math.min(list.length - 1, Math.floor(clamped * list.length))
    const frac = clamped * list.length - idx
    const target = list[idx]
    if (!target) return
    if (currentChapter.value && target.id === currentChapter.value.id) {
      seekFrac.value = frac
      seekTick.value++
      return
    }
    seekFrac.value = frac
    await loadChapterContent(target)
  }

  // 书签跳转：章节 + 章节内比例（frac 为 null 时退化为章节开头）
  async function goToBookmark(chapterId: string | null, frac: number | null): Promise<void> {
    const chapter = (chapterId && flatToc.value.find(c => c.id === chapterId)) || flatToc.value[0]
    if (!chapter) return
    if (frac == null) {
      await loadChapterContent(chapter)
      return
    }
    if (currentChapter.value && currentChapter.value.id === chapter.id) {
      seekFrac.value = frac
      seekTick.value++
      return
    }
    seekFrac.value = frac
    await loadChapterContent(chapter)
  }

  function toggleSidebar(tab?: 'toc' | 'search' | 'bookmarks') {
    if (tab) {
      if (sidebarOpen.value && sidebarTab.value === tab) sidebarOpen.value = false
      else { sidebarOpen.value = true; sidebarTab.value = tab }
    } else { sidebarOpen.value = !sidebarOpen.value }
  }

  // ---- Progress save ----
  function scheduleProgressSave() { if (saveTimer) clearTimeout(saveTimer); saveTimer = setTimeout(() => flushProgress(), 2000) }

  async function flushProgress(): Promise<void> {
    if (!currentBook.value) return
    position.value = { ...position.value, bookId: currentBook.value.id }
    try {
      const db = await getDb()
      await readingQueries.saveProgress(db, position.value)
      await (await import('@/db/queries/books')).updateBook(db, currentBook.value.id, {
        progress: position.value.percentage, lastRead: new Date().toISOString(),
        currentChapterIndex: currentChapterIndex.value, currentCfi: position.value.cfi,
      })
    } catch (e) { console.error('Failed to save progress:', e) }
  }

  return { currentBook, toc, currentChapter, position, settings, content, isLoading, isReaderOpen, sidebarOpen, sidebarTab, seekFrac, seekTick, currentChapterIndex, hasNextChapter, hasPrevChapter, flatToc, openBook, closeBook, loadChapterContent, navigateNext, navigatePrev, setPosition, seekToRatio, goToBookmark, updateSettings, toggleSidebar, flushProgress }
})

function buildTocTree(chapters: TocEntry[]): TocEntry[] {
  const root: TocEntry[] = []
  const map = new Map<string, TocEntry>()
  for (const ch of chapters) map.set(ch.id, { ...ch, children: [] })
  for (const ch of chapters) {
    const node = map.get(ch.id); if (!node) continue
    if (ch.parentId && map.has(ch.parentId)) map.get(ch.parentId)!.children.push(node)
    else root.push(node)
  }
  return root
}

function findChapterForPosition(chapters: TocEntry[], progress: ReadingPosition | null): TocEntry | undefined {
  if (!progress?.chapterId && chapters.length > 0) return chapters[0]
  return chapters.find(c => c.id === progress?.chapterId) || chapters[0]
}

interface ParsedChapterRow {
  id: string
  title: string
  level: number
  href: string
  play_order: number
  parent_id: string | null
}

function normHref(href: string): string {
  return href.split('#')[0].replace(/\\/g, '/').trim()
}

const refreshedBookIds = new Set<string>()
const BARE_CHAPTER_RE = /^(?:Chapter\s+\d+|第[一二三四五六七八九十百千万零\d]+[章节回篇])$/i

// 兼容旧版已入库的 EPUB / AZW3：早期导入时 EPUB 章节名被写死为 "Chapter N"，
// 或 AZW3 拆分的 h2+h4 标题只存了 "第一章" 而缺少具体章名；
// 首次打开时静默重新解析并就地更新 title/level/parent_id（保留原章节 id 以维持书签与进度外键）。
async function refreshLegacyChaptersIfNeeded(
  db: Awaited<ReturnType<typeof getDb>>,
  book: Book,
  chapters: TocEntry[],
): Promise<TocEntry[]> {
  if ((book.format !== 'epub' && book.format !== 'azw3') || chapters.length === 0) return chapters
  if (refreshedBookIds.has(book.id)) return chapters

  const needsRefresh = book.format === 'epub'
    ? chapters.every(ch => /^Chapter \d+$/.test(ch.title.trim()))
    : (() => {
        const subChapters = chapters.filter(ch => ch.level > 0)
        const target = subChapters.length > 0 ? subChapters : chapters
        const bareCount = target.filter(ch => BARE_CHAPTER_RE.test(ch.title.trim())).length
        return bareCount > 0 && bareCount / target.length >= 0.6
      })()
  if (!needsRefresh) return chapters

  refreshedBookIds.add(book.id)

  try {
    const meta = await invoke<{ chapters?: ParsedChapterRow[] }>('parse_book', { filePath: book.filePath })
    const parsed = meta?.chapters
    if (!parsed?.length) return chapters

    const byHref = new Map<string, ParsedChapterRow>()
    for (const p of parsed) {
      const key = normHref(p.href)
      if (!byHref.has(key)) byHref.set(key, p)
    }

    const matched: Array<{ existing: TocEntry; next: ParsedChapterRow }> = []
    const parsedIdToExistingId = new Map<string, string>()
    for (let i = 0; i < chapters.length; i++) {
      const existing = chapters[i]
      const next = byHref.get(normHref(existing.href)) ?? (parsed.length === chapters.length ? parsed[i] : undefined)
      if (!next) continue
      matched.push({ existing, next })
      parsedIdToExistingId.set(next.id, existing.id)
    }

    const hasImprovedTitle = matched.some(({ existing, next }) => {
      const t = next.title.trim()
      return t.length > 0 && t !== existing.title.trim() && !BARE_CHAPTER_RE.test(t)
    })
    if (!hasImprovedTitle) return chapters

    const updatedById = new Map<string, TocEntry>()
    for (const { existing, next } of matched) {
      const mappedParent = next.parent_id ? (parsedIdToExistingId.get(next.parent_id) ?? null) : null
      const safeParent = mappedParent && mappedParent !== existing.id ? mappedParent : null
      if (
        existing.title === next.title
        && existing.level === next.level
        && existing.parentId === safeParent
      ) {
        continue
      }
      await chapterQueries.updateChapterMeta(db, existing.id, {
        title: next.title,
        level: next.level,
        parentId: safeParent,
      })
      updatedById.set(existing.id, {
        ...existing,
        title: next.title,
        level: next.level,
        parentId: safeParent,
      })
    }

    return chapters.map(ch => updatedById.get(ch.id) ?? ch)
  } catch {
    return chapters
  }
}
