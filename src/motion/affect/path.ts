/**
 * Authored-path sampling by ARC LENGTH.
 *
 * The authored Figma geometry (an SVG `d` string) is parsed exactly (M L H V C S Q T Z, absolute + relative; elliptical
 * arcs A are converted to cubics, an approximation with < 0.03 % radius error) and never replaced: every segment is
 * kept as a cubic Bezier (lines are degenerate cubics). An arc-length table is built by adaptive subdivision
 * (flatness 0.02 px, so the length error is far below the 0.5 px budget), then `sample(s)` returns the position, the unit
 * tangent and the signed curvature at arc-length fraction s, evaluated on the true curve (not on the table's polyline).
 * Catmull-Rom (centripetal) is provided ONLY for interpolating between authored points when a path is given as points.
 * Pure maths: no three / React.
 *
 * Curvature sign: kappa = (x'y'' - y'x'') / |v|^3 in the y-down frame, so positive = clockwise on screen.
 */
import type { AuthoredPath } from './types'

/** One cubic Bezier segment (lines and quads are converted exactly). */
export interface Cubic {
  x0: number
  y0: number
  x1: number
  y1: number
  x2: number
  y2: number
  x3: number
  y3: number
}

export interface PathSample {
  x: number
  y: number
  /** Unit tangent. */
  tx: number
  ty: number
  /** Signed curvature (1/px). */
  curvature: number
}

const EPS = 1e-9

/* ------------------------------------------------------------------ parsing */

class Scanner {
  i = 0
  readonly s: string
  constructor(s: string) {
    this.s = s
  }
  skip(): void {
    while (this.i < this.s.length) {
      const c = this.s.charCodeAt(this.i)
      if (c === 32 || c === 44 || c === 9 || c === 10 || c === 13) this.i++
      else break
    }
  }
  eof(): boolean {
    this.skip()
    return this.i >= this.s.length
  }
  peekCmd(): string | null {
    this.skip()
    const c = this.s[this.i]
    return c && /[A-Za-z]/.test(c) ? c : null
  }
  num(): number {
    this.skip()
    const m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(this.s.slice(this.i, this.i + 40))
    if (!m) throw new Error(`path: number expected at ${this.i} in "${this.s}"`)
    this.i += m[0].length
    return parseFloat(m[0])
  }
  flag(): number {
    this.skip()
    const c = this.s[this.i]
    if (c !== '0' && c !== '1') throw new Error(`path: arc flag expected at ${this.i}`)
    this.i++
    return c === '1' ? 1 : 0
  }
}

const lineC = (x0: number, y0: number, x1: number, y1: number): Cubic => ({
  x0, y0, x1: x0 + (x1 - x0) / 3, y1: y0 + (y1 - y0) / 3, x2: x0 + ((x1 - x0) * 2) / 3, y2: y0 + ((y1 - y0) * 2) / 3, x3: x1, y3: y1,
})
const quadC = (x0: number, y0: number, qx: number, qy: number, x1: number, y1: number): Cubic => ({
  x0, y0, x1: x0 + ((qx - x0) * 2) / 3, y1: y0 + ((qy - y0) * 2) / 3, x2: x1 + ((qx - x1) * 2) / 3, y2: y1 + ((qy - y1) * 2) / 3, x3: x1, y3: y1,
})

/** SVG elliptical arc (endpoint form) to cubics (<= 90 degrees each). */
function arcToCubics(x0: number, y0: number, rxIn: number, ryIn: number, rotDeg: number, large: number, sweep: number, x: number, y: number): Cubic[] {
  if ((x0 === x && y0 === y) || rxIn === 0 || ryIn === 0) return [lineC(x0, y0, x, y)]
  let rx = Math.abs(rxIn)
  let ry = Math.abs(ryIn)
  const phi = (rotDeg * Math.PI) / 180
  const cp = Math.cos(phi)
  const sp = Math.sin(phi)
  const dx = (x0 - x) / 2
  const dy = (y0 - y) / 2
  const x1p = cp * dx + sp * dy
  const y1p = -sp * dx + cp * dy
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
  if (lam > 1) {
    const s = Math.sqrt(lam)
    rx *= s
    ry *= s
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p
  let co = Math.sqrt(Math.max(0, num / den))
  if (large === sweep) co = -co
  const cxp = (co * rx * y1p) / ry
  const cyp = (-co * ry * x1p) / rx
  const cx = cp * cxp - sp * cyp + (x0 + x) / 2
  const cy = sp * cxp + cp * cyp + (y0 + y) / 2
  const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
  const th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
  let dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
  if (!sweep && dth > 0) dth -= Math.PI * 2
  else if (sweep && dth < 0) dth += Math.PI * 2
  const n = Math.max(1, Math.ceil(Math.abs(dth) / (Math.PI / 2) - 1e-9))
  const step = dth / n
  const k = (4 / 3) * Math.tan(step / 4)
  const out: Cubic[] = []
  let a0 = th1
  let px = x0
  let py = y0
  for (let i = 0; i < n; i++) {
    const a1 = a0 + step
    const s0 = Math.sin(a0)
    const c0 = Math.cos(a0)
    const s1 = Math.sin(a1)
    const c1 = Math.cos(a1)
    // derivative of the rotated ellipse at a0 and a1
    const d0x = -cp * rx * s0 - sp * ry * c0
    const d0y = -sp * rx * s0 + cp * ry * c0
    const d1x = -cp * rx * s1 - sp * ry * c1
    const d1y = -sp * rx * s1 + cp * ry * c1
    const ex = i === n - 1 ? x : cx + cp * rx * c1 - sp * ry * s1
    const ey = i === n - 1 ? y : cy + sp * rx * c1 + cp * ry * s1
    out.push({ x0: px, y0: py, x1: px + k * d0x, y1: py + k * d0y, x2: ex - k * d1x, y2: ey - k * d1y, x3: ex, y3: ey })
    px = ex
    py = ey
    a0 = a1
  }
  return out
}

/**
 * Parse SVG path data into cubic segments. A later `M` starts a new sub-path; the gap between sub-paths has zero arc length
 * (the sampler jumps), so authored geometry is never bridged.
 */
export function parsePathData(d: string): Cubic[] {
  const sc = new Scanner(d)
  const out: Cubic[] = []
  let cx = 0
  let cy = 0
  let sx = 0
  let sy = 0
  let lcx = 0 // last cubic control (for S)
  let lcy = 0
  let lqx = 0 // last quad control (for T)
  let lqy = 0
  let prev = ''
  let cmd = ''
  while (!sc.eof()) {
    const c = sc.peekCmd()
    if (c) {
      sc.i++
      cmd = c
    } else if (!cmd) throw new Error('path: data must start with a command')
    else if (cmd === 'M') cmd = 'L'
    else if (cmd === 'm') cmd = 'l'
    const rel = cmd === cmd.toLowerCase()
    const up = cmd.toUpperCase()
    const ox = rel ? cx : 0
    const oy = rel ? cy : 0
    let kind = 'other'
    switch (up) {
      case 'M': {
        cx = ox + sc.num()
        cy = oy + sc.num()
        sx = cx
        sy = cy
        break
      }
      case 'L': {
        const x = ox + sc.num()
        const y = oy + sc.num()
        out.push(lineC(cx, cy, x, y))
        cx = x
        cy = y
        break
      }
      case 'H': {
        const x = ox + sc.num()
        out.push(lineC(cx, cy, x, cy))
        cx = x
        break
      }
      case 'V': {
        const y = oy + sc.num()
        out.push(lineC(cx, cy, cx, y))
        cy = y
        break
      }
      case 'C': {
        const x1 = ox + sc.num(), y1 = oy + sc.num(), x2 = ox + sc.num(), y2 = oy + sc.num(), x = ox + sc.num(), y = oy + sc.num()
        out.push({ x0: cx, y0: cy, x1, y1, x2, y2, x3: x, y3: y })
        lcx = x2
        lcy = y2
        cx = x
        cy = y
        kind = 'C'
        break
      }
      case 'S': {
        const x2 = ox + sc.num(), y2 = oy + sc.num(), x = ox + sc.num(), y = oy + sc.num()
        const x1 = prev === 'C' ? 2 * cx - lcx : cx
        const y1 = prev === 'C' ? 2 * cy - lcy : cy
        out.push({ x0: cx, y0: cy, x1, y1, x2, y2, x3: x, y3: y })
        lcx = x2
        lcy = y2
        cx = x
        cy = y
        kind = 'C'
        break
      }
      case 'Q': {
        const qx = ox + sc.num(), qy = oy + sc.num(), x = ox + sc.num(), y = oy + sc.num()
        out.push(quadC(cx, cy, qx, qy, x, y))
        lqx = qx
        lqy = qy
        cx = x
        cy = y
        kind = 'Q'
        break
      }
      case 'T': {
        const x = ox + sc.num(), y = oy + sc.num()
        const qx = prev === 'Q' ? 2 * cx - lqx : cx
        const qy = prev === 'Q' ? 2 * cy - lqy : cy
        out.push(quadC(cx, cy, qx, qy, x, y))
        lqx = qx
        lqy = qy
        cx = x
        cy = y
        kind = 'Q'
        break
      }
      case 'A': {
        const rx = sc.num(), ry = sc.num(), rot = sc.num()
        const large = sc.flag()
        const sweep = sc.flag()
        const x = ox + sc.num(), y = oy + sc.num()
        for (const seg of arcToCubics(cx, cy, rx, ry, rot, large, sweep, x, y)) out.push(seg)
        cx = x
        cy = y
        break
      }
      case 'Z': {
        if (Math.hypot(cx - sx, cy - sy) > EPS) out.push(lineC(cx, cy, sx, sy))
        cx = sx
        cy = sy
        break
      }
      default:
        throw new Error(`path: unsupported command ${cmd}`)
    }
    prev = kind
  }
  return out
}

/* ------------------------------------------------------------------ cubic maths */

function evalCubic(c: Cubic, t: number, out: PathSample): PathSample {
  const u = 1 - t
  out.x = u * u * u * c.x0 + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x3
  out.y = u * u * u * c.y0 + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y3
  const q0 = 3 * u * u
  const q1 = 6 * u * t
  const q2 = 3 * t * t
  let vx = q0 * (c.x1 - c.x0) + q1 * (c.x2 - c.x1) + q2 * (c.x3 - c.x2)
  let vy = q0 * (c.y1 - c.y0) + q1 * (c.y2 - c.y1) + q2 * (c.y3 - c.y2)
  const ax = 6 * (u * (c.x2 - 2 * c.x1 + c.x0) + t * (c.x3 - 2 * c.x2 + c.x1))
  const ay = 6 * (u * (c.y2 - 2 * c.y1 + c.y0) + t * (c.y3 - 2 * c.y2 + c.y1))
  let sp = Math.hypot(vx, vy)
  if (sp < 1e-7) {
    // cusp / coincident control points: fall back to the chord direction
    vx = c.x3 - c.x0
    vy = c.y3 - c.y0
    sp = Math.hypot(vx, vy)
    out.curvature = 0
    if (sp < 1e-7) {
      out.tx = 1
      out.ty = 0
      return out
    }
  } else out.curvature = (vx * ay - vy * ax) / (sp * sp * sp)
  out.tx = vx / sp
  out.ty = vy / sp
  return out
}

const splitCubic = (c: Cubic): [Cubic, Cubic] => {
  const l = (a: number, b: number) => (a + b) / 2
  const x01 = l(c.x0, c.x1), y01 = l(c.y0, c.y1)
  const x12 = l(c.x1, c.x2), y12 = l(c.y1, c.y2)
  const x23 = l(c.x2, c.x3), y23 = l(c.y2, c.y3)
  const xa = l(x01, x12), ya = l(y01, y12)
  const xb = l(x12, x23), yb = l(y12, y23)
  const xm = l(xa, xb), ym = l(ya, yb)
  return [
    { x0: c.x0, y0: c.y0, x1: x01, y1: y01, x2: xa, y2: ya, x3: xm, y3: ym },
    { x0: xm, y0: ym, x1: xb, y1: yb, x2: x23, y2: y23, x3: c.x3, y3: c.y3 },
  ]
}

const distToChord = (px: number, py: number, ax: number, ay: number, bx: number, by: number): number => {
  const dx = bx - ax
  const dy = by - ay
  const l2 = dx * dx + dy * dy
  if (l2 < EPS) return Math.hypot(px - ax, py - ay)
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / l2))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** Flatness tolerance in px for the arc-length table (the polyline is within this of the curve). */
export const FLATNESS = 0.02

/* ------------------------------------------------------------------ ArcPath */

export class ArcPath {
  readonly segs: Cubic[]
  /** Table: cumulative length, segment index and curve parameter at each flattened vertex. */
  private readonly ts: number[] = []
  private readonly ss: number[] = []
  private readonly si: number[] = []
  readonly length: number
  readonly closed: boolean
  private readonly tmp: PathSample = { x: 0, y: 0, tx: 1, ty: 0, curvature: 0 }

  constructor(segs: Cubic[], offset: { x: number; y: number } = { x: 0, y: 0 }) {
    this.segs = segs.map((c) => ({
      x0: c.x0 + offset.x, y0: c.y0 + offset.y, x1: c.x1 + offset.x, y1: c.y1 + offset.y,
      x2: c.x2 + offset.x, y2: c.y2 + offset.y, x3: c.x3 + offset.x, y3: c.y3 + offset.y,
    }))
    let acc = 0
    const tmp = this.tmp
    this.segs.forEach((seg, i) => {
      const pts: number[] = [0]
      const rec = (c: Cubic, t0: number, t1: number, depth: number) => {
        const flat =
          Math.max(distToChord(c.x1, c.y1, c.x0, c.y0, c.x3, c.y3), distToChord(c.x2, c.y2, c.x0, c.y0, c.x3, c.y3)) <= FLATNESS
        if (flat || depth >= 18) {
          pts.push(t1)
          return
        }
        const [a, b] = splitCubic(c)
        const tm = (t0 + t1) / 2
        rec(a, t0, tm, depth + 1)
        rec(b, tm, t1, depth + 1)
      }
      rec(seg, 0, 1, 0)
      let px = seg.x0
      let py = seg.y0
      for (let k = 0; k < pts.length; k++) {
        const t = pts[k]
        if (k > 0) {
          evalCubic(seg, t, tmp)
          acc += Math.hypot(tmp.x - px, tmp.y - py)
          px = tmp.x
          py = tmp.y
        }
        this.ts.push(t)
        this.ss.push(acc)
        this.si.push(i)
      }
    })
    this.length = acc
    const f = this.segs[0]
    const l = this.segs[this.segs.length - 1]
    this.closed = !!f && Math.hypot(f.x0 - l.x3, f.y0 - l.y3) < 1e-6
  }

  /** Sample at arc length `d` (px, clamped to [0, length]). */
  sampleLength(d: number, out: PathSample = { x: 0, y: 0, tx: 1, ty: 0, curvature: 0 }): PathSample {
    const L = this.length
    const dd = L > 0 ? Math.min(L, Math.max(0, d)) : 0
    const ss = this.ss
    // last entry with s <= dd
    let lo = 0
    let hi = ss.length - 1
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1
      if (ss[m] <= dd) lo = m
      else hi = m - 1
    }
    const seg = this.segs[this.si[lo]]
    let t = this.ts[lo]
    if (lo + 1 < ss.length && this.si[lo + 1] === this.si[lo]) {
      const span = ss[lo + 1] - ss[lo]
      if (span > EPS) t += ((dd - ss[lo]) / span) * (this.ts[lo + 1] - this.ts[lo])
    }
    return evalCubic(seg, Math.min(1, Math.max(0, t)), out)
  }

  /** Sample at arc-length fraction s in [0, 1]. */
  sample(s: number, out?: PathSample): PathSample {
    return this.sampleLength(Math.min(1, Math.max(0, s)) * this.length, out)
  }

  /** Arc-length fraction of the point on the path closest to (x, y) (coarse scan then local refinement). */
  closestS(x: number, y: number): number {
    const n = Math.max(32, Math.min(4096, Math.ceil(this.length / 2)))
    let best = 0
    let bd = Infinity
    const p = this.tmp
    for (let i = 0; i <= n; i++) {
      this.sample(i / n, p)
      const d = (p.x - x) ** 2 + (p.y - y) ** 2
      if (d < bd) {
        bd = d
        best = i / n
      }
    }
    let step = 1 / n
    for (let it = 0; it < 24; it++) {
      for (const c of [best - step, best + step]) {
        const s = Math.min(1, Math.max(0, c))
        this.sample(s, p)
        const d = (p.x - x) ** 2 + (p.y - y) ** 2
        if (d < bd) {
          bd = d
          best = s
        }
      }
      step *= 0.6
    }
    return best
  }

  /** Evenly spaced (by arc length) polyline of n + 1 points as a flat [x0, y0, x1, y1, ...]. */
  polyline(n: number): number[] {
    return this.range(0, 1, n)
  }

  /**
   * Progressive reveal: the partial polyline from 0 to `fraction` of the arc length, with a vertex every ~`step` px and
   * the exact end point. The authored geometry is sampled, never re-fitted. Flat [x, y, ...] (empty when fraction <= 0).
   */
  reveal(fraction: number, step = 6): number[] {
    const f = Math.min(1, Math.max(0, fraction))
    if (f <= 0 || this.length <= 0) return []
    return this.range(0, f, Math.max(1, Math.ceil((f * this.length) / Math.max(0.5, step))))
  }

  private range(a: number, b: number, n: number): number[] {
    const out: number[] = []
    const p = this.tmp
    for (let i = 0; i <= n; i++) {
      this.sample(a + ((b - a) * i) / n, p)
      out.push(p.x, p.y)
    }
    return out
  }
}

/** Build an ArcPath from an authored path (applies its `offset`) or a bare `d` string. */
export function buildArcPath(src: AuthoredPath | string, offset?: { x: number; y: number }): ArcPath {
  const d = typeof src === 'string' ? src : src.d
  const off = offset ?? (typeof src === 'string' ? undefined : src.offset)
  return new ArcPath(parsePathData(d), off)
}

/* ------------------------------------------------------------------ Catmull-Rom (only between authored points) */

type V2 = [number, number]

/**
 * Centripetal Catmull-Rom (alpha 0.5: no cusps or self-intersections inside a span) converted to cubic Beziers that pass
 * exactly through every given point. Use ONLY when a trajectory is authored as points and must be interpolated.
 */
export function catmullRomCubics(pts: ReadonlyArray<readonly [number, number]>, alpha = 0.5): Cubic[] {
  const n = pts.length
  if (n < 2) return []
  const P = (i: number): V2 => {
    if (i < 0) return [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]]
    if (i >= n) return [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]]
    return [pts[i][0], pts[i][1]]
  }
  const dist = (a: V2, b: V2) => Math.max(1e-4, Math.pow(Math.hypot(a[0] - b[0], a[1] - b[1]), alpha))
  // Hermite derivative at b (scaled by the b->c interval) from the neighbours a, b, c
  const tan = (a: V2, b: V2, c: V2, dab: number, dbc: number): V2 => [
    dbc * ((b[0] - a[0]) / dab - (c[0] - a[0]) / (dab + dbc) + (c[0] - b[0]) / dbc),
    dbc * ((b[1] - a[1]) / dab - (c[1] - a[1]) / (dab + dbc) + (c[1] - b[1]) / dbc),
  ]
  const out: Cubic[] = []
  for (let i = 0; i < n - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2)
    const d01 = dist(p0, p1), d12 = dist(p1, p2), d23 = dist(p2, p3)
    const m1 = tan(p0, p1, p2, d01, d12)
    // tangent at p2 for the p1->p2 interval: mirror of the same formula seen from the other side
    const m2 = tan(p3, p2, p1, d23, d12)
    out.push({
      x0: p1[0], y0: p1[1], x1: p1[0] + m1[0] / 3, y1: p1[1] + m1[1] / 3,
      x2: p2[0] + m2[0] / 3, y2: p2[1] + m2[1] / 3, x3: p2[0], y3: p2[1],
    })
  }
  return out
}

/** ArcPath through the points (centripetal Catmull-Rom between them). */
export const arcPathThrough = (pts: ReadonlyArray<readonly [number, number]>): ArcPath => new ArcPath(catmullRomCubics(pts))
