import { checkShelf } from './shelf'
import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { invoke } from '@tauri-apps/api/core'
import { useReaderStore } from '@/stores/readerStore'
import { useNoteStore } from '@/stores/noteStore'
import { emitReaderFlip } from '@/composables/readerBus'
import ReaderContent from '@/components/reader/ReaderContent.vue'
import '@/styles/global.css'

const log: string[] = []
function assert(ok: unknown, reason: string) {
  if (!ok) throw Error(reason)
}
const wait = async () => { await nextTick(); await new Promise(resolve => setTimeout(resolve, 250)) }
async function run() {
  const app = createApp(ReaderContent)
  app.use(createPinia())
  const r = useReaderStore()
  const n = useNoteStore()
  let turns = 0
  r.recordFlip = () => { turns++ }
  r.settings = { ...r.settings, readingMode: 'paginated', pageAnimation: 'none' }
  r.currentBook = { id: 'b', format: 'txt', filePath: 'a.txt' } as typeof r.currentBook
  r.currentChapter = { bookId: 'b', id: 'c', children: [], href: 'a.html' } as typeof r.currentChapter
  r.toc = [r.currentChapter!]
  r.content = '短章'
  const host = document.getElementById('app')!
  host.style.height = '520px'
  host.style.width = '780px'
  app.mount(host)
  await wait()
  assert(!host.querySelector('.page-indicator'), '短章额外分页')
  const long = '春风轻轻吹过。'.repeat(2500)
  r.content = '开头' + long + '结尾'
  await wait()
  emitReaderFlip(1)
  await wait()
  assert(r.position.percentage > 0, '翻页不移动')
  const clip = host.querySelector('.page-clip')!
  for (const type of ['pointerdown','pointerup']) {
    clip.dispatchEvent(new PointerEvent(type,{ pointerId:1, pointerType:'mouse', clientX:775, clientY:200, bubbles:true }))
  }
  await wait()
  assert(turns === 2, '按键和边缘点击应各算一次翻页')
  function visible(range: Range) {
    const box = range.getClientRects()[0]
    const clip = host.querySelector('.page-clip')!.getBoundingClientRect()
    log.push(JSON.stringify([clip.width, host.querySelector('.page-indicator')?.textContent, box?.x, box?.y]))
    return box && box.left >= clip.left - 1 && box.right <= clip.right + 1 && box.top >= clip.top && box.bottom <= clip.bottom
  }
  for (const [width, cols] of [[780,1],[901,2],[612,1],[790,2]] as const) {
    host.style.width = width + 'px'
    r.settings = { ...r.settings, columnCount: cols, fontSize: cols === 1 ? 17 : 23 }
    for (const [word, frac] of [['开头',0],['结尾',1]] as const) {
      r.position.cfi = 'frac:' + frac
      r.seekTick++
      await wait()
      const t = host.querySelector('.txt-para')!.firstChild!
      const range = document.createRange()
      range.setStart(t, t.textContent!.indexOf(word))
      range.setEnd(t, range.startOffset + 2)
      assert(visible(range), word + '不可见')
    }
  }
  r.currentBook!.format = 'epub'
  const canvas = document.createElement('canvas')
  canvas.width = 1300
  canvas.height = 2600
  r.images = [canvas.toDataURL()]
  r.content = '<p>开篇</p><img src="sunny-image-0"><p>' + long + '<b>天</b>际</p>'
  r.locate({ query: '天际' })
  await wait()
  const image = host.querySelector('img')!.getBoundingClientRect()
  assert(image.height > 0 && image.height <= 520 && image.width <= 395, '大图越界 ' + JSON.stringify(image))
  const range = Array.from(CSS.highlights.get('sunny0')!)[0] as Range
  assert(range.toString() === '天际' && visible(range), '跨标签搜索定位')
  window.getSelection()!.removeAllRanges()
  window.getSelection()!.addRange(range)
  range.startContainer.parentElement!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  assert(r.selection?.text === '天际', '分页选区')
  n.highlights = [{ id:'h',bookId:'b',chapterId:'c',text:'天际',startCfi:'text:' + r.selection!.start,color:'#ffff00' } as typeof n.highlights[number]]
  r.settings = { ...r.settings, readingMode:'scroll', columnCount:1 }
  r.locate({ note:'h' })
  await wait()
  const frame = host.querySelector('iframe')!.contentWindow!
  assert(frame.scrollY > 0 && frame.CSS.highlights.has('sunny0'), 'iframe 批注重定位')
  assert(turns === 2, '排版和搜索不应增加翻页数')
  const body = frame.document.body
  body.insertAdjacentHTML('afterbegin','<a data-jump="#fn">注</a><p data-anchor="fn">脚注</p>')
  body.querySelector('a')!.click()
  await wait()
  assert(r.returnPoint && frame.scrollY < 10, '脚注跳转失败')
  app.unmount()
  await checkShelf(host, log, assert, wait)
}
run().then(() => invoke('finish', { ok:true, report: log.join(' ') })).catch(e => invoke('finish', { ok:false, report: log.join(' ') + String(e) + e.stack }))
