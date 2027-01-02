import { tr } from '@/i18n'
import { defineStore, storeToRefs } from 'pinia'
import { ref, computed } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import type { Book, TocEntry, ReadingPosition, ChapterContent } from '@/types'
import { getDb } from '@/db'
import { bookPercentage } from '@/composables/readerTheme'
import { parseBookmarkPosition } from '@/utils/bookmark'
import { useStatisticsStore } from './statisticsStore'
import { finishReaderFlip } from '@/composables/readerBus'
import { getBookById } from '@/db/queries/books'
import * as chapterQueries from '@/db/queries/chapters'
import * as readingQueries from '@/db/queries/reading'
import { useSettingsStore } from './settingsStore'

export const useReaderStore = defineStore('reader', () => {
  const currentBook = ref<Book | null>(null)
  const toc = ref<TocEntry[]>([])
  const currentChapter = ref<TocEntry | null>(null)
  const position = ref<ReadingPosition>({ bookId: '', chapterId: null, cfi: null, characterOffset: 0, percentage: 0 })
  const preferences = useSettingsStore()
  const { settings } = storeToRefs(preferences)
  const { updateSettings } = preferences
  const content = ref('')
  const images = ref<string[]>([])
  const statistics = useStatisticsStore()
  const closing = ref(false)
  const isLoading = ref(false)
  const isReaderOpen = ref(false)
  const sidebarOpen = ref(false)
  const sidebarTab = ref<'toc' | 'search' | 'bookmarks'>('toc')
  const loadError = ref('')
  const saveError = ref('')
  let requestId = 0
  let pendingSave = Promise.resolve()
  const selection = ref<{ x: number; y: number; start: number; text: string; chapterId: string } | null>(null)
  const returnPoint = ref<{ chapterId: string; frac: number | null } | null>(null)
  type Target = { query?: string; index?: number; note?: string; fragment?: string }
  const target = ref<Target | null>(null)
  const rawMarkdown = ref(false)
  const markdown = computed(() => /\.(md|markdown)$/i.test(currentBook.value?.filePath ?? ''))
  function locate(value: Target | null) {
    target.value = value
    seekTick.value++
  }
  function recordFlip() {
    if (currentBook.value && isReaderOpen.value) void statistics.recordReadingSession(currentBook.value.id, 0, 1)
  }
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

  // ---- Book lifecycle ----
  // target：外部跳转目标（如书签），优先于上次阅读进度恢复
  async function openBook(bookId: string, target?: { chapterId: string | null; frac: number | null }): Promise<void> {
    const request = ++requestId
    saveError.value = ''
    isReaderOpen.value = true
    isLoading.value = true
    loadError.value = ''
    try {
      const db = await getDb()
      const book = await getBookById(db, bookId)
      if (!book) throw new Error(tr('ui.notFound'))
      let chapters = await chapterQueries.getChaptersByBookId(db, bookId)
      chapters = await refreshLegacyChaptersIfNeeded(db, book, chapters)
      if (!chapters.length) throw new Error(tr('ui.noChapters'))
      const progress = await readingQueries.getProgress(db, bookId)
      await preferences.loadSettings()
      if (request !== requestId) return
      currentBook.value = book
      toc.value = buildTocTree(chapters)
      position.value = progress ?? { bookId, chapterId: null, cfi: null, characterOffset: 0, percentage: 0 }
      const external = chapters.find(c => c.id === target?.chapterId)
      const chapter = external ?? findChapterForPosition(chapters, progress)!
      await loadChapterContent(chapter, external ? target?.frac ?? 0 : undefined)
    } catch (error) {
      if (request === requestId) loadError.value = String(error)
    } finally {
      if (request === requestId) isLoading.value = false
    }
  }

  async function closeBook(): Promise<boolean> {
    if (closing.value) return false
    finishReaderFlip()
    closing.value = true
    ++requestId
    // 同步触发计时器 pause，尾段加入队列后再等待两种写入。
    isReaderOpen.value = false
    isLoading.value = false
    const [, statsSaved] = await Promise.all([flushProgress(), statistics.flushSessions()])
    closing.value = false
    if (!statsSaved || saveError.value) {
      isReaderOpen.value = true
      return false
    }
    loadError.value = ''
    target.value = null
    rawMarkdown.value = false
    returnPoint.value = null
    selection.value = null
    currentBook.value = null
    toc.value = []
    currentChapter.value = null
    content.value = ''
    images.value = []
    sidebarOpen.value = false
    position.value = { bookId: '', chapterId: null, cfi: null, characterOffset: 0, percentage: 0 }
    return true
  }

  // 章节、正文和位置只在同一次请求成功后一起更新。
  async function loadChapterContent(chapter: TocEntry, frac?: number): Promise<void> {
    const book = currentBook.value
    if (closing.value || !book || book.id !== chapter.bookId) return
    const request = ++requestId
    isLoading.value = true
    loadError.value = ''
    try {
      const result = await invoke<ChapterContent>('read_chapter', { filePath: book.filePath, format: book.format, href: chapter.href, raw: rawMarkdown.value })
      if (request !== requestId) return
      target.value = null
      selection.value = null
      currentChapter.value = chapter
      content.value = result.content
      images.value = result.images ?? []
      const restore = frac == null && position.value.chapterId === chapter.id
      const ratio = frac ?? (restore ? parseBookmarkPosition(position.value.cfi) : null)
      position.value = {
        bookId: book.id, chapterId: chapter.id,
        cfi: ratio == null ? null : 'frac:' + ratio.toFixed(5),
        characterOffset: restore ? position.value.characterOffset : 0,
        percentage: ratio == null && restore ? position.value.percentage :
          bookPercentage(currentChapterIndex.value, ratio ?? 0, flatToc.value.length),
      }
      scheduleProgressSave()
    } catch (error) {
      if (request === requestId) loadError.value = String(error)
    } finally {
      if (request === requestId) isLoading.value = false
    }
  }

  async function navigateNext() {
    if (!isLoading.value && hasNextChapter.value) {
      const next = flatToc.value[currentChapterIndex.value + 1]
      await loadChapterContent(next, 0)
      if (currentChapter.value?.id === next.id && !loadError.value) recordFlip()
    }
  }

  async function navigatePrev() {
    if (!isLoading.value && hasPrevChapter.value) {
      const next = flatToc.value[currentChapterIndex.value - 1]
      await loadChapterContent(next, settings.value.readingMode === 'paginated' ? 1 : 0)
      if (currentChapter.value?.id === next.id && !loadError.value) recordFlip()
    }
  }

  function setPosition(pos: Partial<ReadingPosition>) {
    if (closing.value || !currentChapter.value || isLoading.value) return
    position.value = { ...position.value, ...pos }
    scheduleProgressSave()
  }

  async function seekToRatio(ratio: number): Promise<void> {
    const list = flatToc.value
    if (!list.length || !Number.isFinite(ratio)) return
    const scaled = Math.min(1, Math.max(0, ratio)) * list.length
    const idx = Math.min(list.length - 1, Math.floor(scaled))
    await goToBookmark(list[idx].id, scaled - idx)
  }

  async function goToBookmark(chapterId: string | null, frac: number | null): Promise<void> {
    target.value = null
    const chapter = (chapterId && flatToc.value.find(c => c.id === chapterId)) || flatToc.value[0]
    if (!chapter) return
    const ratio = Math.min(1, Math.max(0, frac ?? 0))
    if (currentChapter.value?.id !== chapter.id || isLoading.value) {
      await loadChapterContent(chapter, ratio)
      return
    }
    setPosition({
      cfi: 'frac:' + ratio.toFixed(5), characterOffset: 0,
      percentage: bookPercentage(currentChapterIndex.value, ratio, flatToc.value.length),
    })
    seekTick.value++
  }

  function toggleSidebar(tab?: 'toc' | 'search' | 'bookmarks') {
    if (tab) {
      if (sidebarOpen.value && sidebarTab.value === tab) sidebarOpen.value = false
      else { sidebarOpen.value = true; sidebarTab.value = tab }
    } else { sidebarOpen.value = !sidebarOpen.value }
  }

  // ---- Progress save ----
  function scheduleProgressSave() {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(flushProgress, 2000)
  }

  function flushProgress(): Promise<void> {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = null
    if (!currentChapter.value || !currentBook.value) return pendingSave
    // 离开页面时先捕获快照，串行写入，避免迟到的保存覆盖新位置。
    const snapshot = { ...position.value }
    const index = currentChapterIndex.value
    pendingSave = pendingSave.then(async () => {
      await readingQueries.saveProgress(snapshot, index)
      saveError.value = ''
    }).catch(e => {
      saveError.value = tr('ui.progressError')
      console.error('Failed to save progress:', e)
    })
    return pendingSave
  }

  return {
    selection, returnPoint, target, locate, recordFlip, markdown, rawMarkdown, currentBook, toc, currentChapter, position, settings, content, images, closing, isLoading, isReaderOpen,
    sidebarOpen, sidebarTab, loadError, saveError, seekTick, currentChapterIndex, hasNextChapter,
    hasPrevChapter, flatToc, openBook, closeBook, loadChapterContent, navigateNext, navigatePrev,
    setPosition, seekToRatio, goToBookmark, updateSettings, toggleSidebar, flushProgress,
  }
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
