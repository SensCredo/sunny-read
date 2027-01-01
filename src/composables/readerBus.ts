// 阅读器内部轻量事件总线：ReaderContainer 的键盘/手势入口与
// 渲染器组件（持有分页状态）之间解耦翻页请求。
type FlipHandler = (dir: number) => void

const handlers = new Set<FlipHandler>()

export function onReaderFlip(handler: FlipHandler): () => void {
  handlers.add(handler)
  return () => { handlers.delete(handler) }
}

export function emitReaderFlip(dir: number): void {
  handlers.forEach(h => h(dir))
}

const finishers = new Set<() => void>()

export function onFinishReaderFlip(handler: () => void) {
  finishers.add(handler)
  return () => finishers.delete(handler)
}

export function finishReaderFlip() {
  finishers.forEach(finish => finish())
}
