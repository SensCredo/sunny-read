// 使用和 DOM Range 相同的 UTF-16 偏移。行内标签之间不会插入额外空格。
export function textIndex(root: Element) {
  const doc = root.ownerDocument
  const walker = doc.createTreeWalker(root, 4)
  const nodes: { node: Node; offset: number }[] = []
  let text = ''
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.nodeValue) continue
    nodes.push({ node, offset: text.length })
    text += node.nodeValue
  }
  function at(pos: number) {
    let lo = 0
    let hi = nodes.length
    while (lo + 1 < hi) {
      const mid = (hi + lo) >> 1
      if (nodes[mid].offset <= pos) lo = mid
      else hi = mid
    }
    return nodes[lo]
  }
  function range(start: number, end: number) {
    if (!Number.isInteger(start) || start < 0 || end <= start || end > text.length) return
    const r = doc.createRange()
    const a = at(start)
    const b = at(end - 1)
    r.setStart(a.node, start - a.offset)
    r.setEnd(b.node, end - b.offset)
    return r
  }
  function quote(cfi: string, value: string) {
    let start = cfi.startsWith('text:') ? Number(cfi.slice(5)) : -1
    if (start < 0 || !text.startsWith(value, start)) {
      start = text.indexOf(value)
      if (start < 0 || text.indexOf(value, start + 1) >= 0) return
    }
    return range(start, start + value.length)
  }
  function match(query: string, index: number) {
    const pattern = new RegExp(query.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&'), 'gi')
    for (const m of text.matchAll(pattern)) {
      if (index-- === 0) return range(m.index!, m.index! + m[0].length)
    }
  }
  return { range, quote, match }
}

export function linkTarget(href: string, base: string) {
  if (/[:\\\s]|^\/\//.test(href)) return
  try {
    const url = new URL(href, new URL(base, 'https://book.invalid/'))
    if (url.origin !== 'https://book.invalid') return
    return { path: decodeURIComponent(url.pathname.slice(1)), fragment: decodeURIComponent(url.hash.slice(1)) }
  } catch { return }
}
