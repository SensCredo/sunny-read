// 阅读器共享的主题配色 / 字体映射与进度计算，供 TxtRenderer / EpubRenderer 复用。
export const READER_BG: Record<string, string> = {
  light: '#fff', dark: '#1e1e2e', sepia: '#f4ecd8', eyeCare: '#cce8cf', ink: '#fff',
}
export const READER_FG: Record<string, string> = {
  light: '#333', dark: '#cdd6f4', sepia: '#5b4636', eyeCare: '#333', ink: '#000',
}
export const READER_FF: Record<string, string> = {
  system: '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif',
  serif: '"Noto Serif SC","Source Han Serif SC",Georgia,"SimSun",serif',
  'sans-serif': '-apple-system,"PingFang SC",sans-serif',
  mono: '"JetBrains Mono","Fira Code","Source Code Pro",monospace',
  kaiti: '"KaiTi","STKaiti","楷体","AR PL UKai CN",serif',
  songti: '"SimSun","STSong","宋体","NSimSun","AR PL UMing CN",serif',
  heiti: '"SimHei","STHeiti","黑体","Microsoft YaHei",sans-serif',
  yuanti: '"Yuanti SC","STYuanti","圆体","PingFang SC",sans-serif',
}

// 整书进度 = (当前章节序号 + 章节内比例) / 总章数
export function bookPercentage(chapterIndex: number, chapterFrac: number, totalChapters: number): number {
  if (totalChapters <= 0) return 0
  return Math.min(1, Math.max(0, (chapterIndex + chapterFrac) / totalChapters))
}
