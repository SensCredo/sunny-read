// 统一日期口径：统计聚合、阅读记录一律使用本地日期，避免 UTC 偏移把
// 本地 0~8 点（东八区）的阅读记到“昨天”。
export function localDateString(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// 数据库时间戳两种来源：SQLite datetime('now') 的 "YYYY-MM-DD HH:MM:SS"（UTC，
// 无时区标记）与前端写入的 ISO 字符串。无时区标记时按 UTC 解析。
export function parseDbDate(s: string | null | undefined): Date | null {
  if (!s) return null
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) return new Date(s.replace(' ', 'T') + 'Z')
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}
