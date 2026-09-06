// 书签 position 统一存 "frac:<0~1>"（章节内进度比例，与 reading_progress.cfi 同格式）。
// 历史数据存的是滚动像素偏移或 "0"，无法可靠恢复，返回 null 时跳转退化为章节开头。
export function parseBookmarkPosition(position: string | null | undefined): number | null {
  if (!position || !position.startsWith('frac:')) return null
  const v = parseFloat(position.slice(5))
  if (!Number.isFinite(v)) return null
  return Math.min(0.999, Math.max(0, v))
}
