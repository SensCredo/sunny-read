import { invoke } from '@tauri-apps/api/core'

// 限制在途请求，快速滚动时离开视口的任务不再读取原图。
const cache = new Map<string, string | null>()
const queue = new Set<() => void>()
let running = 0
function pump() {
  for (const task of queue) {
    if (running >= 2) break
    queue.delete(task)
    task()
  }
}
export function requestThumbnail(id: string, show: (url: string | null) => void) {
  let active = true
  const load = () => {
    if (!active) return
    if (cache.has(id)) {
      const url = cache.get(id)!
      cache.delete(id)
      cache.set(id, url)
      show(url)
      return
    }
    running++
    void invoke<string | null>('cover_thumbnail', { id }).then(url => {
      if (cache.size >= 96) cache.delete(cache.keys().next().value!)
      cache.set(id, url)
      if (active) show(url)
    }).catch(() => { if (active) show(null) }).finally(() => { running--; pump() })
  }
  queue.add(load)
  pump()
  return () => { active = false; queue.delete(load) }
}
