import { tr } from '@/i18n'
import { onUnmounted, watch } from 'vue'
import { problem, retry } from '@/utils/storageNotice'
import { linkTarget, textIndex } from '@/utils/textAnchor'
import { parseBookmarkPosition } from '@/utils/bookmark'
import { useNoteStore } from '@/stores/noteStore'
import { useReaderStore } from '@/stores/readerStore'

export function useTextLayer(getRoot: () => Element | null | undefined, reveal: (rect: DOMRect) => void) {
  const reader = useReaderStore()
  const notes = useNoteStore()
  let detach: (() => void) | undefined
  async function jump(href: string) {
    const from = reader.currentChapter
    if (!from) return
    const dest = linkTarget(href, from.href)
    if (!dest) return
    const chapter = href.startsWith('#') ? from : reader.flatToc.find(c => linkTarget(c.href, '')?.path === dest.path)
    if (!chapter) return
    reader.returnPoint = { chapterId: from.id, frac: parseBookmarkPosition(reader.position.cfi) }
    if (from.id !== chapter.id) await reader.goToBookmark(chapter.id, 0)
    if (reader.currentChapter?.id === chapter.id) reader.locate({ fragment: dest.fragment })
  }
  function paint() {
    detach?.()
    const root = getRoot()
    const chapter = reader.currentChapter
    if (!root || !chapter) return
    const doc = root.ownerDocument
    const win = doc.defaultView
    if (!win) return
    const style = doc.createElement('style')
    style.textContent = '[data-jump]{cursor:pointer;text-decoration:underline;color:#4288cd}'
    doc.head.append(style)
    const keys: string[] = []
    function mark(r: Range, color: string) {
      if (!win?.CSS?.highlights || !win.Highlight) return
      const key = 'sunny' + keys.length
      keys.push(key)
      win.CSS.highlights.set(key, new win.Highlight(r))
      const bg = /^#[a-f0-9]{6}$/i.test(color) ? color : '#fff176'
      style.sheet?.insertRule('::highlight(' + key + '){background-color:' + bg + ';color:#202020}')
    }
    const target = reader.target
    let rect: DOMRect | undefined
    const index = (target?.query || notes.highlights.length) ? textIndex(root) : null
    for (const note of notes.highlights) {
      if (note.chapterId !== chapter.id || note.bookId !== chapter.bookId) continue
      const r = index?.quote(note.startCfi, note.text)
      if (r) {
        mark(r, note.color)
        if (target?.note === note.id) rect = r.getClientRects()[0]
      }
    }
    if (target?.query) {
      const range = index?.match(target.query, target.index ?? 0)
      if (range) {
        mark(range, '#ffb743')
        rect = range.getClientRects()[0]
      }
    }
    if (target?.fragment !== undefined) {
      const el = Array.from(root.querySelectorAll('[data-anchor]')).find(n => n.getAttribute('data-anchor') === target.fragment)
      rect = (el ?? root.firstElementChild)?.getClientRects()[0]
    }
    if (rect) reveal(rect)
    else if ((target?.note || target?.query) && root.textContent && !notes.loading) {
      // 较旧书籍可能已替换正文，避免把未找到的选区标在其他句子上。
      problem.value = tr('ui.locationMissing')
      retry.value = undefined
    }
    function select() {
      const selection = win?.getSelection()
      if (!selection?.rangeCount || selection.isCollapsed) { reader.selection = null; return }
      const r = selection.getRangeAt(0)
      if (!root?.contains(r.commonAncestorContainer)) return
      const text = r.toString()
      if (!text.trim()) return
      const prefix = r.cloneRange()
      prefix.selectNodeContents(root)
      prefix.setEnd(r.startContainer, r.startOffset)
      const box = r.getBoundingClientRect()
      const frame = win?.frameElement?.getBoundingClientRect()
      reader.selection = {
        chapterId: chapter!.id, start: prefix.toString().length, text,
        x: Math.max(155, Math.min(window.innerWidth - 155, box.left + box.width / 2 + (frame?.left ?? 0))),
        y: Math.max(74, box.top + (frame?.top ?? 0)),
      }
    }
    function follow(e: Event) {
      const href = (e.target as Element)?.closest?.('[data-jump]')?.getAttribute('data-jump')
      if (href && win?.getSelection()?.isCollapsed && (e.type === 'click' || (e as KeyboardEvent).key === 'Enter')) {
        e.preventDefault()
        void jump(href)
      }
    }
    function activity() {
      if (doc !== document) window.dispatchEvent(new Event('reader-activity'))
    }
    root.addEventListener('pointermove', activity)
    root.addEventListener('mouseup', select)
    root.addEventListener('keyup', select)
    root.addEventListener('click', follow)
    root.addEventListener('keydown', follow)
    detach = () => {
      root.removeEventListener('pointermove', activity)
      root.removeEventListener('mouseup', select)
      root.removeEventListener('keyup', select)
      root.removeEventListener('click', follow)
      root.removeEventListener('keydown', follow)
      for (const k of keys) win.CSS?.highlights?.delete(k)
      style.remove()
    }
  }
  watch(() => notes.highlights, paint, { deep: true, flush: 'post' })
  onUnmounted(() => detach?.())
  return paint
}
