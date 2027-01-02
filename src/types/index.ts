// Book format types
export type BookFormat = 'epub' | 'txt' | 'pdf' | 'mobi' | 'cbz' | 'azw3'
export type BookStatus = 'unread' | 'reading' | 'finished' | 'abandoned'

// Bookshelf types
export type ViewMode = 'grid' | 'list' | 'card'
export type SortField = 'title' | 'author' | 'importDate' | 'lastRead' | 'progress'
export type SortDirection = 'asc' | 'desc'

// Reader types
export type ReaderTheme = 'light' | 'dark' | 'sepia' | 'eyeCare' | 'ink'
export type FontFamily = 'system' | 'serif' | 'sans-serif' | 'mono' | 'kaiti' | 'songti' | 'heiti' | 'yuanti'
export type ReadingMode = 'scroll' | 'paginated'
export type PageAnimation = 'none' | 'slide' | 'flip'
export type AppTheme = 'light' | 'dark' | 'system'

// Core data models
export interface Book {
  id: string
  title: string
  author: string
  coverPath: string | null
  hasCover?: number
  filePath: string
  format: BookFormat
  fileSize: number
  importDate: string
  lastRead: string | null
  progress: number
  rating: number
  status: BookStatus
  description: string
  publisher: string
  isbn: string
  language: string
  pageCount: number
  currentChapterIndex: number
  currentCfi: string | null
}

export interface TocEntry {
  id: string
  bookId: string
  title: string
  level: number
  href: string
  playOrder: number
  parentId: string | null
  children: TocEntry[]
}

export interface ReadingPosition {
  bookId: string
  chapterId: string | null
  cfi: string | null
  characterOffset: number
  percentage: number
}

export interface ReaderSettings {
  fontFamily: FontFamily
  fontSize: number
  lineHeight: number
  marginHorizontal: number
  marginVertical: number
  theme: ReaderTheme
  readingMode: ReadingMode
  columnCount: number
  pageAnimation: PageAnimation
}

export interface Bookmark {
  id: string
  bookId: string
  chapterId: string | null
  position: string
  title: string
  note: string
  createdAt: string
}

export interface Highlight {
  id: string
  bookId: string
  chapterId: string | null
  startCfi: string
  endCfi: string
  text: string
  color: string
  note: string
  createdAt: string
  updatedAt: string
}

export interface SearchResult {
  bookId: string
  chapterId: string
  text: string
  contextBefore: string
  contextAfter: string
  position: number
}

export interface ReadingStat {
  id: string
  bookId: string
  date: string
  durationSeconds: number
  pagesRead: number
}

export interface Category {
  id: string
  name: string
  color: string
  icon: string
}

export interface AppSettings {
  defaultReaderTheme: ReaderTheme
  defaultFontSize: number
  defaultFontFamily: FontFamily
  defaultLineHeight: number
  defaultReadingMode: ReadingMode
  autoSaveInterval: number
  libraryPaths: string[]
  language: string
}

export interface ChapterContent {
  images: string[]
  chapterId: string
  title: string
  content: string
  wordCount: number
}

export interface BookMetadata {
  title: string
  author: string
  coverPath: string | null
  format: string
  fileSize: number
  description: string
  publisher: string
  isbn: string
  language: string
  pageCount: number
  chapters: ChapterInfo[]
}

export interface ChapterInfo {
  id: string
  title: string
  level: number
  href: string
  playOrder: number
  parentId: string | null
}

export interface SearchMatch {
  bookId: string
  chapterId: string
  chapterTitle: string
  text: string
  contextBefore: string
  contextAfter: string
  position: number
}

export interface SortOptions {
  field: SortField
  direction: SortDirection
}

export interface BooksFilter {
  status?: BookStatus
  categoryId?: string
  format?: BookFormat
  query?: string
}
