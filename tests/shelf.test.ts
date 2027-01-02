import { expect, it, vi } from 'vitest'
import { windowRows } from '@/composables/useVirtualScroll'
import { requestThumbnail } from '@/utils/thumbnail'
import zh from '@/i18n/locales/zh-CN'
import en from '@/i18n/locales/en'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@tauri-apps/api/core', () => ({ invoke }))

it('千本书架按列计算首屏和末屏，列表及卡片不多算行距', () => {
  expect(windowRows(1000, 780, 520, 0, 332, 160, 20)).toMatchObject({ start: 0, end: 12, columns: 4, total: 82980 })
  expect(windowRows(999, 780, 520, 82460, 332, 160, 20)).toMatchObject({ start: 988, end: 999 })
  expect(windowRows(1000, 780, 520, 0, 82, 0, 0)).toMatchObject({ end: 8, total: 82000 })
  expect(windowRows(1000, 780, 520, 0, 220, 0, 16)).toMatchObject({ end: 4, total: 219984 })
  expect(windowRows(0, 0, 0, 0, 332, 160, 20)).toMatchObject({ start: 0, end: 0, total: 0 })
})

it('缩略图最多并行两个，移出视口后取消排队并忽略迟到结果，回滚命中缓存', async () => {
  const done: Array<(value: string) => void> = []
  invoke.mockImplementation(() => new Promise<string>(resolve => { done.push(resolve) }))
  const show = vi.fn()
  const cancelFirst = requestThumbnail('a', show)
  requestThumbnail('b', show)
  const cancelThird = requestThumbnail('c', show)
  requestThumbnail('d', show)
  expect(invoke).toHaveBeenCalledTimes(2)
  cancelFirst()
  cancelThird()
  done[0]('first')
  await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(3))
  expect(invoke).toHaveBeenLastCalledWith('cover_thumbnail', { id: 'd' })
  expect(show).not.toHaveBeenCalled()
  done[1]('second')
  done[2]('fourth')
  await vi.waitFor(() => expect(show).toHaveBeenCalledTimes(2))
  requestThumbnail('a', show)
  expect(show).toHaveBeenLastCalledWith('first')
  expect(invoke).toHaveBeenCalledTimes(3)
})

it('中英文界面文案的键和参数一致', () => {
  const signatures = (messages: Record<string, Record<string, string>>) =>
    Object.entries(messages).flatMap(([section, values]) =>
      Object.entries(values).map(([name, value]) =>
        section + '.' + name + (value.match(/\{\d+\}/g) ?? []).sort().join(''))
    ).sort()
  expect(signatures(en)).toEqual(signatures(zh))
})
