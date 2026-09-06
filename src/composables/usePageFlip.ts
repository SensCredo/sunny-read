// 共享翻页动画引擎：requestAnimationFrame 逐帧驱动的拟真纸张翻页。
// 通过分段缓动模拟「提页 → 重力扫动 → 拍落回弹」的物理节奏，
// 用自由边弯曲条带模拟纸张弯折，明暗/光泽/投影逐帧跟随转角变化。
// 单栏为整页绕书脊翻起；双栏为完整一张纸 0°→180° 翻转，背面
// 落下成为新跨页的左栏，静止叶保住尚未被覆盖的旧半页。
// 供 TxtRenderer / EpubRenderer 复用。

export type PageAnimationMode = 'none' | 'slide' | 'flip'

export interface PageFlipOptions {
  wrapper: () => HTMLElement | null
  clip: () => HTMLElement | null
  content: () => HTMLElement | null
  mode: () => PageAnimationMode
  dual: () => boolean
  bg: () => string
  dark: () => boolean
  setPage: (page: number) => void
  savePos: () => void
}

interface Seg {
  t0: number
  t1: number
  a: number
  b: number
  ease: (u: number) => number
}
type Edge = 'left' | 'right'

const easeOutCubic = (u: number): number => 1 - Math.pow(1 - u, 3)
const easeOutQuad = (u: number): number => 1 - (1 - u) * (1 - u)
const easeInQuad = (u: number): number => u * u
const easeInOutSine = (u: number): number => -(Math.cos(Math.PI * u) - 1) / 2
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

function segVal(segs: Seg[], t: number): number {
  const last = segs[segs.length - 1]
  for (const s of segs) {
    if (t <= s.t1 || s === last) {
      const u = clamp01((t - s.t0) / Math.max(1e-6, s.t1 - s.t0))
      return s.a + (s.b - s.a) * s.ease(u)
    }
  }
  return last.b
}

// 转角关键帧（度）。负角 = 绕书脊向左翻（前进），正角 = 向右翻（后退）。
// 前进：先较快提页，随后重力加速扫过，末段贴着书脊收没。
// 后退单栏：书页从竖直释放、加速落下，轻微过拍后回弹归平。
// 双栏：完整一张纸，过竖直后背面展开落到另一半页上，带拍落回弹。
const SEGS_FWD_SINGLE: Seg[] = [
  { t0: 0, t1: 0.26, a: 0, b: -26, ease: easeOutCubic },
  { t0: 0.26, t1: 0.86, a: -26, b: -83, ease: easeInQuad },
  { t0: 0.86, t1: 1, a: -83, b: -90, ease: easeInQuad },
]
const SEGS_FWD_DUAL: Seg[] = [
  { t0: 0, t1: 0.2, a: 0, b: -32, ease: easeOutCubic },
  { t0: 0.2, t1: 0.46, a: -32, b: -96, ease: easeInQuad },
  { t0: 0.46, t1: 0.82, a: -96, b: -177, ease: easeInQuad },
  { t0: 0.82, t1: 0.91, a: -177, b: -183.5, ease: easeOutCubic },
  { t0: 0.91, t1: 1, a: -183.5, b: -180, ease: easeInOutSine },
]
const SEGS_BACK_SINGLE: Seg[] = [
  { t0: 0, t1: 0.1, a: -90, b: -82, ease: easeOutQuad },
  { t0: 0.1, t1: 0.8, a: -82, b: -4, ease: easeInQuad },
  { t0: 0.8, t1: 0.9, a: -4, b: 1.8, ease: easeOutCubic },
  { t0: 0.9, t1: 1, a: 1.8, b: 0, ease: easeInOutSine },
]
const SEGS_BACK_DUAL: Seg[] = [
  { t0: 0, t1: 0.2, a: 0, b: 32, ease: easeOutCubic },
  { t0: 0.2, t1: 0.46, a: 32, b: 96, ease: easeInQuad },
  { t0: 0.46, t1: 0.82, a: 96, b: 177, ease: easeInQuad },
  { t0: 0.82, t1: 0.91, a: 177, b: 183.5, ease: easeOutCubic },
  { t0: 0.91, t1: 1, a: 183.5, b: 180, ease: easeInOutSine },
]

const SLIDE_MS = 380

interface FrontParts {
  face: HTMLElement
  strip: HTMLElement
  edgeShade: HTMLElement
  sheen: HTMLElement
  stripShade: HTMLElement
  seamShade: HTMLElement
}
interface BackParts {
  face: HTMLElement
  shade: HTMLElement
}
interface CoverParts {
  leaf: HTMLElement
  shade: HTMLElement
}

function shadowAlpha(dark: boolean, light: number, heavy: number): string {
  const v = dark ? heavy : light
  return `rgba(0,0,0,${v})`
}

export function usePageFlip(o: PageFlipOptions) {
  let animating = false
  let reducedMotion = false
  if (typeof matchMedia === 'function') {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    reducedMotion = mq.matches
    mq.addEventListener?.('change', (e) => {
      reducedMotion = e.matches
    })
  }

  function snapTo(page: number): void {
    const el = o.content()
    const clip = o.clip()
    if (!el || !clip) return
    el.style.transition = 'none'
    el.style.transform = `translateX(-${page * clip.clientWidth}px)`
  }

  function settle(page: number): void {
    o.setPage(page)
    snapTo(page)
    o.savePos()
  }

  function slideTo(page: number): void {
    const el = o.content()
    const clip = o.clip()
    if (!el || !clip) {
      settle(page)
      return
    }
    animating = true
    o.setPage(page)
    o.savePos()
    el.style.transition = `transform ${SLIDE_MS}ms cubic-bezier(0.22, 0.61, 0.36, 1)`
    el.style.transform = `translateX(-${page * clip.clientWidth}px)`
    window.setTimeout(() => {
      el.style.transition = 'none'
      animating = false
    }, SLIDE_MS + 30)
  }

  function cloneOf(content: HTMLElement, wrapW: number, translate: number, left: number): HTMLElement {
    const c = content.cloneNode(true) as HTMLElement
    c.style.transition = 'none'
    c.style.position = 'absolute'
    c.style.top = '0'
    c.style.left = `${left}px`
    c.style.width = `${wrapW}px`
    c.style.transform = `translateX(${translate}px)`
    return c
  }

  // 翻动页的正面：主区域 + 自由边弯曲条带 + 逐帧明暗层
  function buildFrontFace(opts: {
    content: HTMLElement
    wrapW: number
    leafW: number
    curlW: number
    bg: string
    dark: boolean
    page: number
    offset: number
    freeEdge: Edge
  }): FrontParts {
    const { content, wrapW, leafW, curlW, bg, dark, page, offset, freeEdge } = opts
    const translate = -(page * wrapW + offset)
    const right = freeEdge === 'right'

    const face = document.createElement('div')
    face.style.cssText =
      'position:absolute;inset:0;transform:rotateY(0deg);transform-style:preserve-3d;backface-visibility:hidden;'

    const mainClip = document.createElement('div')
    mainClip.style.cssText = `position:absolute;top:0;bottom:0;overflow:hidden;background:${bg};`
    if (right) {
      mainClip.style.left = '0'
      mainClip.style.width = `${leafW - curlW}px`
    } else {
      mainClip.style.left = `${curlW}px`
      mainClip.style.right = '0'
    }
    mainClip.appendChild(cloneOf(content, wrapW, translate, right ? 0 : -curlW))

    // 折痕落在主页面上的阴影（随弯曲出现）
    const seamShade = document.createElement('div')
    seamShade.style.cssText = `position:absolute;top:0;bottom:0;${right ? 'right' : 'left'}:0;width:34px;pointer-events:none;opacity:0;`
      + `background:${right ? 'linear-gradient(to left,' : 'linear-gradient(to right,'}${shadowAlpha(dark, 0.2, 0.34)},transparent);`

    // 页面倾斜时朝自由边加深的整体明暗
    const edgeShade = document.createElement('div')
    edgeShade.style.cssText = `position:absolute;inset:0;pointer-events:none;opacity:0;`
      + `background:${right ? 'linear-gradient(to right,transparent 52%,' : 'linear-gradient(to left,transparent 52%,'}${shadowAlpha(dark, 0.38, 0.5)});`

    // 掠过页面的高光带
    const sheen = document.createElement('div')
    sheen.style.cssText =
      'position:absolute;inset:0;pointer-events:none;opacity:0;will-change:transform,opacity;'
      + 'background:linear-gradient(100deg,transparent 34%,rgba(255,255,255,0.16) 47%,rgba(255,255,255,0.05) 55%,transparent 68%);'

    // 自由边弯曲条带：绕折缝再做一次额外旋转，模拟纸页弯折
    const strip = document.createElement('div')
    strip.style.cssText = `position:absolute;top:0;bottom:0;width:${curlW}px;overflow:hidden;background:${bg};`
      + `backface-visibility:hidden;will-change:transform;transform:rotateY(0deg);`
    if (right) {
      strip.style.right = '0'
      strip.style.transformOrigin = 'left center'
    } else {
      strip.style.left = '0'
      strip.style.transformOrigin = 'right center'
    }
    strip.appendChild(cloneOf(content, wrapW, translate, right ? -(leafW - curlW) : 0))

    const stripShade = document.createElement('div')
    stripShade.style.cssText = `position:absolute;inset:0;pointer-events:none;opacity:0;`
      + `background:${right ? 'linear-gradient(to right,rgba(0,0,0,0.14),' : 'linear-gradient(to left,rgba(0,0,0,0.14),'}${shadowAlpha(dark, 0.34, 0.46)});`

    strip.appendChild(stripShade)
    face.appendChild(mainClip)
    face.appendChild(seamShade)
    face.appendChild(edgeShade)
    face.appendChild(sheen)
    face.appendChild(strip)
    return { face, strip, edgeShade, sheen, stripShade, seamShade }
  }

  // 翻动页的背面（双栏整页翻转时落到另一半页上的那一面）
  function buildBackFace(opts: {
    content: HTMLElement
    wrapW: number
    bg: string
    dark: boolean
    page: number
    offset: number
    spineEdge: Edge
  }): BackParts {
    const { content, wrapW, bg, dark, page, offset, spineEdge } = opts
    const right = spineEdge === 'right'
    const face = document.createElement('div')
    face.style.cssText = `position:absolute;inset:0;overflow:hidden;background:${bg};`
      + 'transform:rotateY(180deg);backface-visibility:hidden;'
    face.appendChild(cloneOf(content, wrapW, -(page * wrapW + offset), 0))

    // 靠书脊的静止沟谷阴影
    const gutter = document.createElement('div')
    gutter.style.cssText = `position:absolute;top:0;bottom:0;${right ? 'right' : 'left'}:0;width:30px;pointer-events:none;`
      + `background:${right ? 'linear-gradient(to left,' : 'linear-gradient(to right,'}${shadowAlpha(dark, 0.13, 0.3)} 0,${shadowAlpha(dark, 0.05, 0.12)} 10px,transparent 30px);`

    // 下落过程中逐渐加深的投影
    const shade = document.createElement('div')
    shade.style.cssText = `position:absolute;inset:0;pointer-events:none;opacity:0;`
      + `background:${right ? 'linear-gradient(to left,' : 'linear-gradient(to right,'}${shadowAlpha(dark, 0.3, 0.42)},transparent 55%);`

    face.appendChild(gutter)
    face.appendChild(shade)
    return { face, shade }
  }

  // 静止叶：双栏翻页时盖住「暂时不动」的半页，直到落下的书页覆盖它
  function buildCoverLeaf(opts: {
    content: HTMLElement
    wrapW: number
    bg: string
    dark: boolean
    page: number
    offset: number
    spineEdge: Edge
  }): CoverParts {
    const { content, wrapW, bg, dark, page, offset, spineEdge } = opts
    const right = spineEdge === 'right'
    const leaf = document.createElement('div')
    leaf.style.cssText = `position:absolute;top:0;bottom:0;width:50%;z-index:4;overflow:hidden;background:${bg};pointer-events:none;`
    // 书脊在静止叶右缘 → 叶子占左半页；在左缘 → 占右半页
    if (right) {
      leaf.style.left = '0'
      leaf.style.right = '50%'
    } else {
      leaf.style.left = '50%'
      leaf.style.right = '0'
    }
    leaf.appendChild(cloneOf(content, wrapW, -(page * wrapW + offset), 0))

    const gutter = document.createElement('div')
    gutter.style.cssText = `position:absolute;top:0;bottom:0;${right ? 'right' : 'left'}:0;width:30px;pointer-events:none;`
      + `background:${right ? 'linear-gradient(to left,' : 'linear-gradient(to right,'}${shadowAlpha(dark, 0.13, 0.3)} 0,${shadowAlpha(dark, 0.05, 0.12)} 10px,transparent 30px);`

    const shade = document.createElement('div')
    shade.style.cssText = `position:absolute;inset:0;pointer-events:none;opacity:0;`
      + `background:${right ? 'linear-gradient(to left,' : 'linear-gradient(to right,'}${shadowAlpha(dark, 0.3, 0.42)},transparent 60%);`

    leaf.appendChild(gutter)
    leaf.appendChild(shade)
    return { leaf, shade }
  }

  function flipTo(dir: number, from: number, to: number, durOverride?: number): void {
    if (animating) return
    const mode = o.mode()
    if (mode === 'none' || reducedMotion) {
      settle(to)
      return
    }
    if (mode === 'slide') {
      slideTo(to)
      return
    }

    const wrap = o.wrapper()
    const clip = o.clip()
    const content = o.content()
    if (!wrap || !clip || !content) {
      settle(to)
      return
    }
    const w = clip.clientWidth
    if (w <= 0) {
      settle(to)
      return
    }

    const dual = o.dual()
    const forward = dir > 0
    const bg = o.bg()
    const dark = o.dark()

    // 底层内容切换时机：前进与双栏后退在起始时切换（翻起的页面逐渐
    // 露出新页 / 被掀起半页逐渐露出新半页）；单栏后退保持旧页不动，
    // 直到落下的书页完全盖住再切换，避免同内容"隐身"穿帮。
    if (forward || dual) {
      o.setPage(to)
      snapTo(to)
      o.savePos()
    }

    animating = true

    // 投影层：翻动的书页投在下方页面上的软阴影，随转角呼吸
    const cast = document.createElement('div')
    cast.style.cssText =
      'position:absolute;top:0;bottom:0;z-index:2;pointer-events:none;opacity:0;will-change:transform,opacity;'
    let castBase = ''
    if (dual) {
      cast.style.left = '50%'
      cast.style.width = `${w * 0.5}px`
      cast.style.background = `linear-gradient(to right,transparent 4%,${shadowAlpha(dark, 0.3, 0.44)} 50%,transparent 96%)`
      cast.style.transformOrigin = '50% 50%'
      castBase = 'translateX(-50%)'
    } else {
      cast.style.left = '0'
      cast.style.width = `${w * 0.52}px`
      cast.style.background = `linear-gradient(to right,${shadowAlpha(dark, 0.36, 0.48)},${shadowAlpha(dark, 0.12, 0.18)} 42%,transparent 75%)`
      cast.style.transformOrigin = 'left center'
    }
    cast.style.transform = castBase
    wrap.appendChild(cast)

    // 翻动叶
    const leaf = document.createElement('div')
    leaf.style.cssText =
      'position:absolute;top:0;bottom:0;z-index:6;pointer-events:none;transform-style:preserve-3d;will-change:transform;'
    if (dual && forward) {
      leaf.style.left = '50%'
      leaf.style.right = '0'
      leaf.style.transformOrigin = 'left center'
    } else if (dual) {
      leaf.style.left = '0'
      leaf.style.right = '50%'
      leaf.style.transformOrigin = 'right center'
    } else {
      leaf.style.left = '0'
      leaf.style.right = '0'
      leaf.style.transformOrigin = 'left center'
    }

    const leafW = dual ? w / 2 : w
    const curlW = leafW * (dual ? 0.22 : 0.2)
    const freeEdge: Edge = dual && !forward ? 'left' : 'right'

    const front = buildFrontFace({
      content,
      wrapW: w,
      leafW,
      curlW,
      bg,
      dark,
      // 前进（单/双栏）与双栏后退：正面都是被翻走的那半页（from）；
      // 仅单栏后退是「上一页落下覆盖」，正面为 to。
      page: forward || dual ? from : to,
      offset: dual && forward ? w / 2 : 0,
      freeEdge,
    })
    leaf.appendChild(front.face)

    let back: BackParts | null = null
    if (dual) {
      back = buildBackFace({
        content,
        wrapW: w,
        bg,
        dark,
        page: to,
        offset: forward ? 0 : w / 2,
        spineEdge: forward ? 'right' : 'left',
      })
      leaf.appendChild(back.face)
    }

    let cover: CoverParts | null = null
    if (dual) {
      cover = buildCoverLeaf({
        content,
        wrapW: w,
        bg,
        dark,
        page: from,
        offset: forward ? 0 : w / 2,
        spineEdge: forward ? 'right' : 'left',
      })
      wrap.appendChild(cover.leaf)
    }
    wrap.appendChild(leaf)

    const dur = Math.max(120, durOverride ?? (dual ? 780 : 640))
    const segs = forward
      ? dual
        ? SEGS_FWD_DUAL
        : SEGS_FWD_SINGLE
      : dual
        ? SEGS_BACK_DUAL
        : SEGS_BACK_SINGLE
    const maxCurl = dual ? (forward ? 30 : 26) : forward ? 26 : 20
    const bowMax = dual ? 30 : 24
    const castPeak = dark ? 0.46 : 0.34
    const curlSign = freeEdge === 'right' ? -1 : 1

    const t0 = performance.now()
    const frame = (now: number): void => {
      const t = clamp01((now - t0) / dur)
      const theta = segVal(segs, t)
      const a = Math.abs(theta)
      const s90 = Math.sin((Math.min(a, 90) * Math.PI) / 180)
      const sFull = Math.sin((Math.min(a, 180) * Math.PI) / 180)
      // 弯曲量：飞行中段最大，两端归平；接近立直时收敛避免露馅
      const curl = Math.min(
        maxCurl * Math.sin(Math.PI * clamp01(t / (dual ? 0.46 : 0.94))),
        Math.max(0, 88 - a),
      )
      const curlRatio = maxCurl > 0 ? curl / maxCurl : 0
      // 纸页向读者的隆起：世界坐标系下轻微抬升
      const bow = bowMax * Math.sin(Math.PI * t)

      leaf.style.transform = `translateZ(${bow.toFixed(1)}px) rotateY(${theta.toFixed(2)}deg)`
      front.strip.style.transform = `rotateY(${(curlSign * curl).toFixed(2)}deg)`
      front.edgeShade.style.opacity = (0.34 * s90).toFixed(3)
      front.sheen.style.opacity = (0.8 * s90).toFixed(3)
      front.sheen.style.transform = `translateX(${(leafW * (0.55 - 0.85 * Math.min(a / 90, 1))).toFixed(1)}px)`
      front.stripShade.style.opacity = (0.6 * curlRatio).toFixed(3)
      front.seamShade.style.opacity = (0.9 * curlRatio).toFixed(3)

      const castOp = castPeak * sFull
      cast.style.opacity = castOp.toFixed(3)
      cast.style.transform = castBase ? `${castBase} scaleX(${(0.35 + 0.65 * sFull).toFixed(3)})` : `scaleX(${(0.35 + 0.65 * sFull).toFixed(3)})`
      if (cover) cover.shade.style.opacity = Math.min(1, castOp * 1.15).toFixed(3)
      if (back) back.shade.style.opacity = (0.24 * Math.sin(clamp01((a - 90) / 90) * Math.PI)).toFixed(3)

      if (t < 1) {
        requestAnimationFrame(frame)
        return
      }
      if (!forward && !dual) settle(to)
      leaf.remove()
      cast.remove()
      if (cover) cover.leaf.remove()
      animating = false
    }
    requestAnimationFrame(frame)
  }

  return { flipTo, isAnimating: () => animating }
}
