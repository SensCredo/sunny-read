// 共享翻页动画引擎：多段铰接纸张网格 + requestAnimationFrame 逐帧驱动。
// 纸页被切成 3~6 条首尾铰接的竖条（骨骼链），每条同时带正反两面，
// 弯曲量由「提页 → 空气阻力拖尾 → 由书脊向外逐段展平」的物理曲线给出；
// 明暗采用逐顶点 Gouraud 近似（静态渐变 + 仅动画 opacity），
// 投影、书脊折痕、纸边高光均随转角实时变化，并按主题调校纸张光学参数。
// 支持：中途打断（flush）、鼠标/触摸拖拽翻页（可中途取消或带速度提交）。
// 供 TxtRenderer / EpubRenderer 复用。
import { onScopeDispose } from 'vue'
import type { ReaderTheme } from '@/types'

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
  theme?: () => ReaderTheme
  getPage?: () => number
  getTotalPages?: () => number
  onBoundaryFlip?: (dir: number) => void
}

export interface FlipOptions {
  durOverride?: number
  yRatio?: number
}

interface PaperSpec {
  shadowRgb: string
  backPaperBg: string
  shadeMax: number
  sheenMax: number
  sheenColor: string
  castPeak: number
  edgeBorder: string
  gutterA: number
}

const PAPER: Record<ReaderTheme, PaperSpec> = {
  light: {
    shadowRgb: '18,16,14', backPaperBg: '#f3f1ec', shadeMax: 0.34, sheenMax: 0.2,
    sheenColor: '255,255,255', castPeak: 0.3, edgeBorder: 'rgba(0,0,0,0.16)', gutterA: 0.13,
  },
  sepia: {
    shadowRgb: '46,28,10', backPaperBg: '#e7dcc4', shadeMax: 0.36, sheenMax: 0.18,
    sheenColor: '255,250,240', castPeak: 0.34, edgeBorder: 'rgba(46,28,10,0.22)', gutterA: 0.15,
  },
  eyeCare: {
    shadowRgb: '12,26,16', backPaperBg: '#bcdac0', shadeMax: 0.32, sheenMax: 0.16,
    sheenColor: '255,255,255', castPeak: 0.28, edgeBorder: 'rgba(0,0,0,0.16)', gutterA: 0.13,
  },
  ink: {
    shadowRgb: '0,0,0', backPaperBg: '#ececec', shadeMax: 0.26, sheenMax: 0.05,
    sheenColor: '255,255,255', castPeak: 0.24, edgeBorder: 'rgba(0,0,0,0.16)', gutterA: 0.12,
  },
  dark: {
    shadowRgb: '0,0,0', backPaperBg: '#161622', shadeMax: 0.48, sheenMax: 0.09,
    sheenColor: '210,220,255', castPeak: 0.46, edgeBorder: 'rgba(255,255,255,0.14)', gutterA: 0.3,
  },
}

const STRIP_WEIGHTS: Record<number, number[]> = {
  6: [0.22, 0.2, 0.18, 0.16, 0.13, 0.11],
  5: [0.25, 0.22, 0.2, 0.18, 0.15],
  4: [0.3, 0.26, 0.24, 0.2],
  3: [0.4, 0.34, 0.26],
}

const RAD = Math.PI / 180
const SLIDE_MS = 380

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))
const clampR = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
const smooth = (x: number): number => {
  const t = clamp01(x)
  return t * t * (3 - 2 * t)
}
const easeInOutSine = (u: number): number => -(Math.cos(Math.PI * u) - 1) / 2
const easeInOutCubic = (u: number): number => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2)
const easeInQuad = (u: number): number => u * u
const easeOutCubic = (u: number): number => 1 - Math.pow(1 - u, 3)
const easeDual = (u: number): number => 0.6 * easeInOutSine(u) + 0.4 * easeInOutCubic(u)
const easeSingleFwd = (u: number): number => 0.55 * easeInOutSine(u) + 0.45 * easeInQuad(u)
const easeSingleBack = (u: number): number => 0.5 * easeInOutSine(u) + 0.5 * easeInOutCubic(u)

// 打光：前左上方的阅读灯
const LIGHT_X = Math.sin(-22 * RAD)
const LIGHT_Z = Math.cos(-22 * RAD)
const E0 = LIGHT_Z
const HALF_LEN = Math.hypot(LIGHT_X, LIGHT_Z + 1)
const HALF_X = LIGHT_X / HALF_LEN
const HALF_Z = (LIGHT_Z + 1) / HALF_LEN

function frontShade(deg: number): number {
  const r = deg * RAD
  const e = Math.max(0, Math.sin(r) * LIGHT_X + Math.cos(r) * LIGHT_Z)
  return clamp01((E0 - e) / E0)
}
function backShade(deg: number): number {
  const r = deg * RAD
  const e = Math.max(0, -Math.sin(r) * LIGHT_X - Math.cos(r) * LIGHT_Z)
  return clamp01((E0 - e) / E0)
}

function mk(css: string): HTMLDivElement {
  const d = document.createElement('div')
  d.style.cssText = css
  return d
}

// 只克隆翻页动画需要的前若干子节点，避免整章 DOM 被反复深拷贝
function buildPrunedTemplate(
  content: HTMLElement,
  clip: HTMLElement,
  currentPage: number,
  maxNeededPage: number,
  wrapW: number,
): { template: HTMLElement; stripCount: number } {
  let template: HTMLElement
  const kids = content.children
  if (kids.length > 40) {
    template = content.cloneNode(false) as HTMLElement
    const clipLeft = clip.getBoundingClientRect().left
    const cutoffX = clipLeft + (maxNeededPage - currentPage + 1) * wrapW + 80
    let after = 0
    for (let i = 0; i < kids.length; i++) {
      const child = kids[i] as HTMLElement
      if (child.getBoundingClientRect().left > cutoffX) {
        if (after >= 3) break
        after++
      }
      template.appendChild(child.cloneNode(true))
    }
  } else {
    template = content.cloneNode(true) as HTMLElement
  }
  const nodeCount = template.getElementsByTagName('*').length
  const stripCount = nodeCount <= 350 ? 6 : nodeCount <= 900 ? 5 : nodeCount <= 1800 ? 4 : 3
  return { template, stripCount }
}

function cloneFromTemplate(template: HTMLElement, wrapW: number, translate: number, left: number): HTMLElement {
  const c = template.cloneNode(true) as HTMLElement
  c.style.transition = 'none'
  c.style.position = 'absolute'
  c.style.top = '0'
  c.style.left = `${left}px`
  c.style.width = `${wrapW}px`
  c.style.height = '100%'
  c.style.transform = `translateX(${translate}px)`
  return c
}

interface Strip {
  bone: HTMLElement
  frontIn: HTMLElement
  frontOut: HTMLElement
  frontSheen: HTMLElement
  backIn: HTMLElement
  backOut: HTMLElement
  backSheen: HTMLElement
}

interface Rig {
  forward: boolean
  dual: boolean
  pose: (p: number, vel: number) => void
  destroy: () => void
}

interface Active {
  finish: () => void
  abort: () => void
}

interface DragState {
  id: number
  sx: number
  sy: number
  lx: number
  lt: number
  vx: number
  dragging: boolean
  yRatio: number
  rect: DOMRect
  dir: number
  from: number
  to: number
  d3: boolean
  rig: Rig | null
  targetP: number
  curP: number
  lastFrame: number
  span: number
  vel: number
}

export function usePageFlip(o: PageFlipOptions) {
  let animating = false
  let reducedMotion = false
  let active: Active | null = null
  let rafId = 0
  let lastFlipTime = -1e9
  let g: DragState | null = null

  if (typeof matchMedia === 'function') {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    reducedMotion = mq.matches
    const onMotionChange = (e: MediaQueryListEvent) => { reducedMotion = e.matches }
    mq.addEventListener?.('change', onMotionChange)
    onScopeDispose(() => mq.removeEventListener?.('change', onMotionChange))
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

  function tween(dur: number, step: (u: number) => void, end: () => void): void {
    const t0 = performance.now()
    const frame = (now: number): void => {
      const u = clamp01((now - t0) / Math.max(1, dur))
      step(u)
      if (u < 1) {
        rafId = requestAnimationFrame(frame)
        return
      }
      end()
    }
    rafId = requestAnimationFrame(frame)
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
    let finished = false
    let timer = 0
    const done = (): void => {
      if (finished) return
      finished = true
      window.clearTimeout(timer)
      el.style.transition = 'none'
      animating = false
      active = null
    }
    timer = window.setTimeout(done, SLIDE_MS + 30)
    active = { finish: done, abort: done }
  }

  // 构建一页纸的 3D 骨骼网格与投影层；返回 pose(p) 逐帧驱动
  function buildRig(dir: number, from: number, to: number, yRatio: number): Rig | null {
    const wrap = o.wrapper()
    const clip = o.clip()
    const content = o.content()
    if (!wrap || !clip || !content) return null
    const w = clip.clientWidth
    if (w <= 0) return null

    const dual = o.dual()
    const forward = dir > 0
    const spineLeft = !(dual && !forward)
    const bg = o.bg()
    const themeKey = o.theme?.() ?? (o.dark() ? 'dark' : 'light')
    const spec = PAPER[themeKey] ?? PAPER.light
    const sh = spec.shadowRgb
    const leafW = dual ? w / 2 : w

    const { template, stripCount } = buildPrunedTemplate(content, clip, from, Math.max(from, to), w)
    const weights = STRIP_WEIGHTS[stripCount]
    const N = weights.length
    const segW = weights.map((x) => leafW * x)
    const dist: number[] = [0]
    for (let i = 0; i < N; i++) dist.push(dist[i] + segW[i])

    const P = Math.max(1600, Math.round(w * 2.1))
    wrap.style.perspective = `${P}px`
    wrap.style.perspectiveOrigin = `50% ${(30 + 40 * clamp01(yRatio)).toFixed(1)}%`

    // ---- 投影层：翻动书页投在下方页面上的软阴影 ----
    const cast = mk(
      'position:absolute;top:0;bottom:0;z-index:2;pointer-events:none;opacity:0;will-change:transform,opacity;'
        + `width:${leafW}px;`,
    )
    if (dual && forward) {
      cast.style.left = '50%'
      cast.style.transformOrigin = 'left center'
    } else if (dual) {
      cast.style.left = '0'
      cast.style.transformOrigin = 'right center'
    } else {
      cast.style.left = '0'
      cast.style.transformOrigin = 'left center'
    }
    const castDir = spineLeft ? 'to right' : 'to left'
    cast.style.background = `linear-gradient(${castDir},rgba(${sh},0.58) 0%,rgba(${sh},0.34) 35%,rgba(${sh},0.12) 75%,rgba(${sh},0) 100%)`
    cast.style.transform = 'scaleX(0.02)'

    // ---- 书脊折痕加深层（翻起时更深） ----
    const spineShadow = mk('position:absolute;top:0;bottom:0;z-index:5;pointer-events:none;opacity:0;')
    if (dual) {
      spineShadow.style.left = 'calc(50% - 30px)'
      spineShadow.style.width = '60px'
      spineShadow.style.background = `linear-gradient(to right,rgba(${sh},0),rgba(${sh},0.5) 50%,rgba(${sh},0))`
    } else {
      spineShadow.style.left = '0'
      spineShadow.style.width = '26px'
      spineShadow.style.background = `linear-gradient(to right,rgba(${sh},0.5),rgba(${sh},0))`
    }

    // ---- 静止叶（仅双栏）：保住尚未被覆盖的半页 ----
    let coverLeaf: HTMLElement | null = null
    let coverShade: HTMLElement | null = null
    if (dual) {
      const spineEdge = forward ? 'right' : 'left'
      coverLeaf = mk(
        `position:absolute;top:0;bottom:0;width:50%;z-index:4;overflow:hidden;background:${bg};pointer-events:none;`
          + (forward ? 'left:0;right:50%;' : 'left:50%;right:0;'),
      )
      coverLeaf.appendChild(cloneFromTemplate(template, w, -(from * w + (forward ? 0 : w / 2)), 0))
      coverLeaf.appendChild(
        mk(
          `position:absolute;top:0;bottom:0;${spineEdge}:0;width:30px;pointer-events:none;`
            + `background:linear-gradient(${forward ? 'to left' : 'to right'},rgba(${sh},${spec.gutterA}) 0,rgba(${sh},${spec.gutterA * 0.4}) 10px,rgba(${sh},0) 30px);`,
        ),
      )
      coverShade = mk(
        `position:absolute;top:0;bottom:0;${spineEdge}:0;width:100%;pointer-events:none;opacity:0;`
          + `transform-origin:${spineEdge} center;transform:scaleX(0.02);`
          + `background:linear-gradient(${forward ? 'to left' : 'to right'},rgba(${sh},0.7) 0,rgba(${sh},0.38) 50%,rgba(${sh},0) 100%);`,
      )
      coverLeaf.appendChild(coverShade)
    }

    // ---- 翻动叶：骨骼链 ----
    const leaf = mk(
      `position:absolute;top:0;bottom:0;z-index:6;pointer-events:none;transform-style:preserve-3d;will-change:transform;width:${leafW}px;`,
    )
    if (dual && forward) {
      leaf.style.left = '50%'
      leaf.style.transformOrigin = 'left center'
    } else if (dual) {
      leaf.style.left = '0'
      leaf.style.transformOrigin = 'right center'
    } else {
      leaf.style.left = '0'
      leaf.style.transformOrigin = 'left center'
    }

    const frontPage = forward || dual ? from : to
    const frontOffset = dual && forward ? w / 2 : 0
    const frontTranslate = -(frontPage * w + frontOffset)
    const backOffset = forward ? 0 : w / 2
    const backTranslate = -(to * w + backOffset)

    const frontInDir = spineLeft ? 'to right' : 'to left'
    const frontOutDir = spineLeft ? 'to left' : 'to right'
    const backInDir = spineLeft ? 'to left' : 'to right'
    const backOutDir = spineLeft ? 'to right' : 'to left'
    const shadeLayer = (d: string): HTMLElement =>
      mk(
        `position:absolute;inset:0;pointer-events:none;opacity:0;background:linear-gradient(${d},rgba(${sh},1),rgba(${sh},0));`,
      )
    const sheenLayer = (): HTMLElement =>
      mk(`position:absolute;inset:0;pointer-events:none;opacity:0;background:rgba(${spec.sheenColor},1);`)
    const gutterLayer = (edge: string, d: string): HTMLElement =>
      mk(
        `position:absolute;top:0;bottom:0;${edge}:0;width:24px;pointer-events:none;`
          + `background:linear-gradient(${d},rgba(${sh},${spec.gutterA}) 0,rgba(${sh},${spec.gutterA * 0.4}) 9px,rgba(${sh},0) 24px);`,
      )
    const rimLayer = (edge: string): HTMLElement =>
      mk(
        `position:absolute;top:0;bottom:0;${edge}:0;width:1.5px;pointer-events:none;opacity:0;background:${spec.edgeBorder};`,
      )

    const strips: Strip[] = []
    const rims: HTMLElement[] = []
    let parent: HTMLElement = leaf
    for (let i = 0; i < N; i++) {
      const bleed = i < N - 1 ? 1 : 0
      const clipW = segW[i] + bleed
      const bone = mk(
        `position:absolute;top:0;bottom:0;width:${segW[i]}px;transform-style:preserve-3d;will-change:transform;`,
      )
      if (spineLeft) {
        bone.style.left = i === 0 ? '0' : `${segW[i - 1]}px`
        bone.style.transformOrigin = 'left center'
      } else {
        bone.style.right = i === 0 ? '0' : `${segW[i - 1]}px`
        bone.style.transformOrigin = 'right center'
      }
      parent.appendChild(bone)
      parent = bone

      // 正面
      const frontClip = mk(
        `position:absolute;top:0;bottom:0;${spineLeft ? 'left' : 'right'}:0;width:${clipW}px;overflow:hidden;background:${bg};`
          + 'backface-visibility:hidden;-webkit-backface-visibility:hidden;transform:translateZ(0.2px);contain:layout style paint;',
      )
      const frontLeft = spineLeft ? -dist[i] : -(leafW - dist[i + 1] - bleed)
      frontClip.appendChild(cloneFromTemplate(template, w, frontTranslate, frontLeft))
      if (dual && i === 0) {
        frontClip.appendChild(gutterLayer(spineLeft ? 'left' : 'right', spineLeft ? 'to right' : 'to left'))
      }
      const frontIn = shadeLayer(frontInDir)
      const frontOut = shadeLayer(frontOutDir)
      const frontSheen = sheenLayer()
      frontClip.appendChild(frontIn)
      frontClip.appendChild(frontOut)
      frontClip.appendChild(frontSheen)
      if (i === N - 1) {
        const rim = rimLayer(spineLeft ? 'right' : 'left')
        frontClip.appendChild(rim)
        rims.push(rim)
      }
      bone.appendChild(frontClip)

      // 背面
      const backClip = mk(
        `position:absolute;top:0;bottom:0;${spineLeft ? 'left' : 'right'}:0;width:${clipW}px;overflow:hidden;`
          + 'backface-visibility:hidden;-webkit-backface-visibility:hidden;transform:rotateY(180deg) translateZ(0.2px);contain:layout style paint;',
      )
      if (dual) {
        backClip.style.background = bg
        const backLeft = spineLeft ? -(leafW - dist[i + 1] - bleed) : -dist[i]
        backClip.appendChild(cloneFromTemplate(template, w, backTranslate, backLeft))
        if (i === 0) {
          backClip.appendChild(gutterLayer(spineLeft ? 'right' : 'left', spineLeft ? 'to left' : 'to right'))
        }
      } else {
        backClip.style.background = `linear-gradient(${backInDir},rgba(0,0,0,0.05),rgba(0,0,0,0)),${spec.backPaperBg}`
      }
      const backIn = shadeLayer(backInDir)
      const backOut = shadeLayer(backOutDir)
      const backSheen = sheenLayer()
      backClip.appendChild(backIn)
      backClip.appendChild(backOut)
      backClip.appendChild(backSheen)
      if (i === N - 1) {
        const rim = rimLayer(spineLeft ? 'left' : 'right')
        backClip.appendChild(rim)
        rims.push(rim)
      }
      bone.appendChild(backClip)

      strips.push({ bone, frontIn, frontOut, frontSheen, backIn, backOut, backSheen })
    }

    wrap.appendChild(cast)
    if (coverLeaf) wrap.appendChild(coverLeaf)
    wrap.appendChild(spineShadow)
    wrap.appendChild(leaf)

    // 弯曲量在各关节上的分配：翻起（peel）集中在外侧，拖尾（lag）均匀
    const wp: number[] = []
    let wpSum = 0
    for (let k = 1; k < N; k++) {
      const f = (k - 1) / Math.max(1, N - 2)
      const v = Math.pow(0.25 + f, 2)
      wp.push(v)
      wpSum += v
    }
    for (let i = 0; i < wp.length; i++) wp[i] /= wpSum

    const phi = new Array<number>(N).fill(0)
    const vPhi = (v: number): number => (v === 0 ? phi[0] : v === N ? phi[N - 1] : (phi[v - 1] + phi[v]) / 2)

    const pose = (pIn: number, vel: number): void => {
      const p = clamp01(pIn)
      let theta0: number
      let peel: number
      let lag: number
      let lo: number
      let hi: number
      let waveBase = 0
      let waveSpan = 0
      if (dual) {
        const sign = spineLeft ? -1 : 1
        theta0 = sign * 180 * easeDual(clamp01(p / 0.87))
        peel = sign * 16 * Math.sin(Math.PI * clamp01(p / 0.3))
        lag = -sign * (40 + 10 * vel) * Math.pow(Math.sin(Math.PI * clamp01((p - 0.14) / 0.86)), 1.1)
        lo = sign < 0 ? -180 : 0
        hi = sign < 0 ? 0 : 180
        waveBase = 0.13
        waveSpan = 0.19
      } else if (forward) {
        theta0 = -126 * easeSingleFwd(p)
        peel = -18 * Math.sin(Math.PI * clamp01(p / 0.32))
        lag = (30 + 8 * vel) * Math.sin(Math.PI * clamp01((p - 0.18) / 0.82))
        lo = -132
        hi = 0
      } else {
        theta0 = -124 * (1 - easeSingleBack(clamp01(p / 0.86)))
        peel = 0
        lag = -(34 + 8 * vel) * Math.pow(Math.sin(Math.PI * p), 1.05)
        lo = -132
        hi = 0
        waveBase = 0.14
        waveSpan = 0.18
      }

      let acc = theta0
      phi[0] = clampR(acc, lo, hi)
      for (let k = 1; k < N; k++) {
        const f = (k - 1) / Math.max(1, N - 2)
        // 内侧关节先展平、外侧最后落定：由书脊向自由边依次「展开」
        const ww = waveSpan > 0 ? smooth((1 - p) / (waveBase + waveSpan * (1 - f))) : 1
        acc += peel * wp[k - 1] + (lag * ww) / (N - 1)
        phi[k] = clampR(acc, lo, hi)
      }

      leaf.style.transform = `translateZ(0.5px) rotateY(${phi[0].toFixed(2)}deg)`
      for (let k = 1; k < N; k++) {
        strips[k].bone.style.transform = `rotateY(${(phi[k] - phi[k - 1]).toFixed(2)}deg)`
      }

      // 自由边投影位置（沿「起始侧」方向为正）与最大抬升
      let xTip = 0
      let zTip = 0
      for (let i = 0; i < N; i++) {
        const r = phi[i] * RAD
        xTip += segW[i] * Math.cos(r)
        zTip += segW[i] * Math.abs(Math.sin(r))
      }
      const persp = clampR(P / (P - zTip), 1, 1.8)

      // 逐顶点 Gouraud 明暗 + 镜面高光（仅写 opacity）
      for (let i = 0; i < N; i++) {
        const s = strips[i]
        const a = vPhi(i)
        const b = vPhi(i + 1)
        s.frontIn.style.opacity = (spec.shadeMax * frontShade(a)).toFixed(3)
        s.frontOut.style.opacity = (spec.shadeMax * frontShade(b)).toFixed(3)
        s.backIn.style.opacity = (spec.shadeMax * backShade(a)).toFixed(3)
        s.backOut.style.opacity = (spec.shadeMax * backShade(b)).toFixed(3)
        const r = phi[i] * RAD
        const ns = Math.sin(r)
        const nc = Math.cos(r)
        const dotH = ns * HALF_X + nc * HALF_Z
        const amp = Math.abs(ns)
        s.frontSheen.style.opacity = (spec.sheenMax * Math.min(1, Math.pow(Math.max(0, dotH), 7) * amp * 1.5)).toFixed(3)
        s.backSheen.style.opacity = (spec.sheenMax * Math.min(1, Math.pow(Math.max(0, -dotH), 7) * amp * 1.5)).toFixed(3)
      }
      const rimOp = clamp01(Math.abs(Math.sin(phi[0] * RAD)) * 1.8).toFixed(3)
      for (const rim of rims) rim.style.opacity = rimOp

      // 起始侧投影：随抬升呼吸，越过竖直后迅速淡出
      const absTheta = Math.abs(phi[0])
      const castW = Math.min(leafW, Math.max(0, xTip) * persp) + zTip * 0.45
      const lift = Math.pow(clamp01(zTip / (leafW * 0.28)), 0.8)
      const away = 1 - smooth((absTheta - 85) / 50)
      cast.style.transform = `scaleX(${clampR(castW / leafW, 0.02, 1).toFixed(3)})`
      cast.style.opacity = (spec.castPeak * lift * away).toFixed(3)

      // 落点侧（双栏）：落下的书页在静止叶上投出的先行阴影
      if (coverShade) {
        const xDest = Math.max(0, -xTip) * persp + zTip * 0.35
        const landing = 1 - smooth((absTheta - 150) / 30)
        coverShade.style.transform = `scaleX(${clampR(xDest / leafW, 0.02, 1).toFixed(3)})`
        coverShade.style.opacity = clamp01(spec.castPeak * 2 * smooth((absTheta - 55) / 55) * landing).toFixed(3)
      }

      spineShadow.style.opacity = (
        0.75 * Math.abs(Math.sin(phi[0] * RAD)) * Math.pow(Math.sin(Math.PI * p), 0.5)
      ).toFixed(3)
    }

    const destroy = (): void => {
      leaf.remove()
      cast.remove()
      spineShadow.remove()
      coverLeaf?.remove()
      wrap.style.perspective = ''
      wrap.style.perspectiveOrigin = ''
    }

    pose(0, 0)
    return { forward, dual, pose, destroy }
  }

  function flipTo(dir: number, from: number, to: number, optsOrDur?: number | FlipOptions): void {
    const opts: FlipOptions = typeof optsOrDur === 'number' ? { durOverride: optsOrDur } : (optsOrDur ?? {})
    if (active) flush()
    const mode = o.mode()
    if (mode === 'none' || reducedMotion) {
      settle(to)
      return
    }
    if (mode === 'slide') {
      slideTo(to)
      return
    }

    const now = performance.now()
    const fast = now - lastFlipTime < 450
    lastFlipTime = now

    const rig = buildRig(dir, from, to, opts.yRatio ?? 0.5)
    if (!rig) {
      settle(to)
      return
    }
    const { forward, dual } = rig

    // 底层内容切换时机：前进与双栏后退在起始时切换（翻起的页面逐渐露出新页）；
    // 单栏后退保持旧页不动，直到落下的书页完全盖住再切换。
    if (forward || dual) {
      o.setPage(to)
      snapTo(to)
      o.savePos()
    }
    animating = true

    const base = dual ? 660 : 540
    const dur = Math.max(120, opts.durOverride ?? (fast ? (dual ? 420 : 350) : base))
    const vel = clamp01((base - dur) / 260)

    let ended = false
    const end = (): void => {
      if (ended) return
      ended = true
      cancelAnimationFrame(rafId)
      if (!forward && !dual) settle(to)
      rig.destroy()
      animating = false
      active = null
    }
    active = {
      finish: end,
      abort: () => {
        if (ended) return
        ended = true
        cancelAnimationFrame(rafId)
        rig.destroy()
        animating = false
        active = null
      },
    }
    tween(dur, (u) => rig.pose(u, vel), end)
  }

  // 立即落定进行中的自动翻页 / 滑动，以便下一次翻页干净起步
  function flush(): void {
    active?.finish()
  }

  // 中止翻页或拖拽，不触发 savePos；用于卸载、换章、重排、模式切换
  function cancel(): void {
    active?.abort()
    active = null
    g = null
    animating = false
  }

  function requestFlip(dir: number, yRatio: number): void {
    flush()
    if (!o.getPage || !o.getTotalPages) return
    const from = o.getPage()
    const to = from + dir
    if (to < 0 || to >= o.getTotalPages()) {
      o.onBoundaryFlip?.(dir)
      return
    }
    flipTo(dir, from, to, { yRatio })
  }

  // ---- 拖拽翻页 ----
  function startDrag3D(s: DragState): void {
    if (o.mode() !== 'flip' || reducedMotion || !o.getPage || !o.getTotalPages) return
    flush()
    const from = o.getPage()
    const to = from + s.dir
    if (to < 0 || to >= o.getTotalPages()) return
    const rig = buildRig(s.dir, from, to, s.yRatio)
    if (!rig) return
    s.from = from
    s.to = to
    s.rig = rig
    s.d3 = true
    s.span = rig.dual ? s.rect.width * 0.62 : s.rect.width * 0.72
    if (rig.forward || rig.dual) snapTo(to)
    animating = true
    active = { finish: () => abortDrag(s), abort: () => abortDrag(s) }
    s.lastFrame = performance.now()
    const loop = (now: number): void => {
      if (!s.d3) return
      const dt = Math.max(1, now - s.lastFrame)
      s.lastFrame = now
      s.curP += (s.targetP - s.curP) * (1 - Math.exp(-dt / 55))
      if (Math.abs(s.targetP - s.curP) < 0.0005) s.curP = s.targetP
      rig.pose(s.curP, s.vel)
      rafId = requestAnimationFrame(loop)
    }
    rafId = requestAnimationFrame(loop)
  }

  function abortDrag(s: DragState): void {
    cancelAnimationFrame(rafId)
    const rig = s.rig
    if (s.d3 && rig) {
      if (rig.forward || rig.dual) snapTo(s.from)
      rig.destroy()
    }
    s.d3 = false
    animating = false
    active = null
  }

  function commitDrag(s: DragState): void {
    const rig = s.rig
    if (!rig) return
    cancelAnimationFrame(rafId)
    s.d3 = false
    o.setPage(s.to)
    o.savePos()
    let ended = false
    const end = (): void => {
      if (ended) return
      ended = true
      cancelAnimationFrame(rafId)
      if (!rig.forward && !rig.dual) snapTo(s.to)
      rig.destroy()
      animating = false
      active = null
    }
    active = { finish: end, abort: end }
    const from = s.curP
    const base = rig.dual ? 660 : 540
    tween(
      Math.max(180, (1 - from) * base * 0.85),
      (u) => rig.pose(from + (1 - from) * easeInOutSine(u), s.vel),
      end,
    )
  }

  function revertDrag(s: DragState): void {
    const rig = s.rig
    if (!rig) return
    cancelAnimationFrame(rafId)
    s.d3 = false
    let ended = false
    const end = (): void => {
      if (ended) return
      ended = true
      cancelAnimationFrame(rafId)
      if (rig.forward || rig.dual) snapTo(s.from)
      rig.destroy()
      animating = false
      active = null
    }
    active = { finish: end, abort: end }
    const from = s.curP
    tween(Math.max(150, from * 360), (u) => rig.pose(from * (1 - easeOutCubic(u)), 0), end)
  }

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
    const el = e.currentTarget as HTMLElement
    const rect = el.getBoundingClientRect()
    // 鼠标拖动正文用于选字，两侧保留拖动翻页，触屏可滑动整页。
    if ((e.target as Element)?.closest?.('[data-jump]')) return
    if (e.pointerType === 'mouse' && e.clientX > rect.left + 24 && e.clientX < rect.right - 24) return
    g = {
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      lx: e.clientX,
      lt: e.timeStamp,
      vx: 0,
      dragging: false,
      yRatio: clamp01((e.clientY - rect.top) / Math.max(1, rect.height)),
      rect,
      dir: 0,
      from: 0,
      to: 0,
      d3: false,
      rig: null,
      targetP: 0,
      curP: 0,
      lastFrame: 0,
      span: 1,
      vel: 0,
    }
  }

  const onPointerMove = (e: PointerEvent): void => {
    const s = g
    if (!s || e.pointerId !== s.id) return
    const dt = e.timeStamp - s.lt
    if (dt > 0) {
      const v = (e.clientX - s.lx) / dt
      s.vx = s.vx * 0.55 + v * 0.45
      s.lx = e.clientX
      s.lt = e.timeStamp
    }
    const dx = e.clientX - s.sx
    const dy = e.clientY - s.sy
    if (!s.dragging) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 0.75) {
        s.dragging = true
        try {
          ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        } catch {
          /* ignore */
        }
        s.dir = dx < 0 ? 1 : -1
        startDrag3D(s)
      } else {
        return
      }
    }
    if (s.d3) {
      const prog = s.dir > 0 ? -dx : dx
      s.targetP = clamp01(prog / s.span)
      s.vel = clamp01(Math.abs(s.vx) / 1.6)
    }
  }

  const finishPointer = (e: PointerEvent, cancelled: boolean): void => {
    const s = g
    if (!s || e.pointerId !== s.id) return
    g = null
    try {
      ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    const dx = e.clientX - s.sx
    const dy = e.clientY - s.sy
    if (!s.dragging) {
      if (cancelled || Math.hypot(dx, dy) > 14) return
      requestFlip(e.clientX - s.rect.left < s.rect.width / 2 ? -1 : 1, s.yRatio)
      return
    }
    const velInDir = s.dir > 0 ? -s.vx : s.vx
    if (s.rig) {
      if (!s.d3) return
      if (cancelled) {
        revertDrag(s)
        return
      }
      if (s.targetP > 0.24 || (s.targetP > 0.05 && velInDir > 0.32)) commitDrag(s)
      else revertDrag(s)
      return
    }
    if (cancelled) return
    const prog = s.dir > 0 ? -dx : dx
    if (prog > 36 || velInDir > 0.35) requestFlip(s.dir, s.yRatio)
  }

  const gestureHandlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e: PointerEvent): void => finishPointer(e, false),
    onPointerCancel: (e: PointerEvent): void => finishPointer(e, true),
  }

  return { flipTo, flush, cancel, isAnimating: () => animating, gestureHandlers }
}
