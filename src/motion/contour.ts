/**
 * Deformable closed contour for the Pet (GlowLab "plasticine", made constrained).
 *
 * Pure maths (no three / React), y up, unit = rest radius. The contour is N points in CCW order. `rest` is the shape the
 * player chose (always valid); `disp` is what is drawn: it chases `rest` through a spring, so a release wobbles back
 * elastically. Every pull is projected back into the legal set and validated:
 *   - area is scaled to the rest area on every step (|A / A0 - 1| <= areaTol, 3 %),
 *   - the uniform edge stretch ratio (perimeter / rest perimeter, edges are re-sampled at equal arc length) stays in
 *     [minStretch, maxStretch],
 *   - the turning angle at every vertex stays below maxTurn (bending / curvature limit),
 *   - the radius about the centroid stays within [rMin, rMax] and the shape stays convex-ish (solidity >= minSolidity),
 *   - no two non-adjacent segments cross (checked for the rest shape on every move, and for the drawn shape every frame),
 *   - both eyes (pills at the rest face positions) keep a margin inside the outline.
 * A move that would break a rule is bisected (6 halvings) down to the largest legal fraction, or rejected.
 */

export interface ContourLimits {
  n: number
  minStretch: number
  maxStretch: number
  /** Maximum exterior angle at a vertex (radians). A rest circle with n = 56 turns 0.112 per vertex. */
  maxTurn: number
  rMin: number
  rMax: number
  minSolidity: number
  areaTol: number
  /** Distance the eye pills must keep from the outline (rest-radius units). */
  eyeMargin: number
  /** Gaussian reach of a pull around the grabbed point. */
  sigma: number
}

export const CONTOUR_LIMITS: ContourLimits = {
  n: 56,
  minStretch: 0.96,
  maxStretch: 1.5,
  maxTurn: 0.5,
  rMin: 0.5,
  rMax: 1.9,
  minSolidity: 0.9,
  areaTol: 0.03,
  eyeMargin: 0.08,
  sigma: 0.32,
}

/** Eye pills in rest-radius units (y up): centres, half width, half height. */
export const EYES = { x: 0.19, y: 0.04, hw: 0.07, hh: 0.165 }

export type Pts = Float64Array

export const polyArea = (a: ArrayLike<number>, n: number): number => {
  let s = 0
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    s += a[2 * i] * a[2 * j + 1] - a[2 * j] * a[2 * i + 1]
  }
  return Math.abs(s) / 2
}

export const polyCentroid = (a: ArrayLike<number>, n: number): [number, number] => {
  let s = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const cr = a[2 * i] * a[2 * j + 1] - a[2 * j] * a[2 * i + 1]
    s += cr
    cx += (a[2 * i] + a[2 * j]) * cr
    cy += (a[2 * i + 1] + a[2 * j + 1]) * cr
  }
  if (Math.abs(s) < 1e-12) return [0, 0]
  return [cx / (3 * s), cy / (3 * s)]
}

export const perimeter = (a: ArrayLike<number>, n: number): number => {
  let p = 0
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    p += Math.hypot(a[2 * j] - a[2 * i], a[2 * j + 1] - a[2 * i + 1])
  }
  return p
}

const orient = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)

/** True when any two non-adjacent segments properly cross. O(n^2), n <= 64: about 1.8k tests. */
export function selfIntersects(a: ArrayLike<number>, n: number): boolean {
  for (let i = 0; i < n; i++) {
    const i2 = (i + 1) % n
    const ax = a[2 * i]
    const ay = a[2 * i + 1]
    const bx = a[2 * i2]
    const by = a[2 * i2 + 1]
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const j2 = (j + 1) % n
      const cx = a[2 * j]
      const cy = a[2 * j + 1]
      const dx = a[2 * j2]
      const dy = a[2 * j2 + 1]
      const o1 = orient(ax, ay, bx, by, cx, cy)
      const o2 = orient(ax, ay, bx, by, dx, dy)
      const o3 = orient(cx, cy, dx, dy, ax, ay)
      const o4 = orient(cx, cy, dx, dy, bx, by)
      if (o1 * o2 < 0 && o3 * o4 < 0) return true
    }
  }
  return false
}

export function pointInPoly(a: ArrayLike<number>, n: number, x: number, y: number): boolean {
  let c = false
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = a[2 * i]
    const yi = a[2 * i + 1]
    const xj = a[2 * j]
    const yj = a[2 * j + 1]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

export function distToPoly(a: ArrayLike<number>, n: number, x: number, y: number): number {
  let best = Infinity
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const ax = a[2 * i]
    const ay = a[2 * i + 1]
    const dx = a[2 * j] - ax
    const dy = a[2 * j + 1] - ay
    const l2 = dx * dx + dy * dy
    const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2))
    best = Math.min(best, Math.hypot(x - (ax + dx * t), y - (ay + dy * t)))
  }
  return best
}

function hullArea(a: ArrayLike<number>, n: number): number {
  const idx = Array.from({ length: n }, (_, i) => i).sort((p, q) => a[2 * p] - a[2 * q] || a[2 * p + 1] - a[2 * q + 1])
  const cross = (o: number, p: number, q: number) => orient(a[2 * o], a[2 * o + 1], a[2 * p], a[2 * p + 1], a[2 * q], a[2 * q + 1])
  const lo: number[] = []
  for (const i of idx) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], i) <= 0) lo.pop()
    lo.push(i)
  }
  const up: number[] = []
  for (let k = idx.length - 1; k >= 0; k--) {
    const i = idx[k]
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], i) <= 0) up.pop()
    up.push(i)
  }
  lo.pop()
  up.pop()
  const h = lo.concat(up)
  const buf = new Float64Array(h.length * 2)
  h.forEach((i, k) => {
    buf[2 * k] = a[2 * i]
    buf[2 * k + 1] = a[2 * i + 1]
  })
  return polyArea(buf, h.length)
}

/** Largest exterior angle (radians) at any vertex of a CCW polygon. */
export function maxTurning(a: ArrayLike<number>, n: number): number {
  let m = 0
  for (let i = 0; i < n; i++) {
    const p = (i + n - 1) % n
    const q = (i + 1) % n
    const e1x = a[2 * i] - a[2 * p]
    const e1y = a[2 * i + 1] - a[2 * p + 1]
    const e2x = a[2 * q] - a[2 * i]
    const e2y = a[2 * q + 1] - a[2 * i + 1]
    const t = Math.atan2(e1x * e2y - e1y * e2x, e1x * e2x + e1y * e2y)
    m = Math.max(m, Math.abs(t))
  }
  return m
}

export interface ContourCheck {
  ok: boolean
  reason: string
  area: number
  stretch: number
  turn: number
  rMin: number
  rMax: number
  solidity: number
}

export class Contour {
  readonly n: number
  readonly lim: ContourLimits
  readonly area0: number
  readonly perim0: number
  rest: Pts
  disp: Pts
  vel: Pts
  /** Grab point (rest space) while a pull is in progress. */
  g: [number, number] = [0, 0]
  grabbed = false
  /** Accumulated pull distance (rest-radius units), drives "shaped enough". */
  pulled = 0
  /** Moves the constraints rejected / clipped (feedback + tests). */
  rejected = 0
  clipped = 0
  /** Spring of the drawn contour toward the rest shape. */
  K = 120
  D = 19

  constructor(lim: Partial<ContourLimits> = {}) {
    this.lim = { ...CONTOUR_LIMITS, ...lim }
    this.n = this.lim.n
    this.rest = new Float64Array(this.n * 2)
    this.disp = new Float64Array(this.n * 2)
    this.vel = new Float64Array(this.n * 2)
    this.setCircle()
    this.area0 = polyArea(this.rest, this.n)
    this.perim0 = perimeter(this.rest, this.n)
  }

  setCircle(): void {
    for (let i = 0; i < this.n; i++) {
      const a = (i / this.n) * Math.PI * 2
      this.rest[2 * i] = Math.cos(a)
      this.rest[2 * i + 1] = Math.sin(a)
    }
    this.disp.set(this.rest)
    this.vel.fill(0)
  }

  /** Serialisable rest shape (rounded), recentred. */
  toArray(): number[] {
    return Array.from(this.rest, (v) => Math.round(v * 1e4) / 1e4)
  }

  /** Load a stored shape; anything that fails the checks falls back to the circle. Returns whether it was accepted. */
  load(arr: ReadonlyArray<number> | null | undefined): boolean {
    if (!arr || arr.length !== this.n * 2 || arr.some((v) => !Number.isFinite(v))) {
      this.setCircle()
      return false
    }
    const t = Float64Array.from(arr)
    if (!this.check(t).ok) {
      this.setCircle()
      return false
    }
    this.rest.set(t)
    this.disp.set(t)
    this.vel.fill(0)
    return true
  }

  /* ------------------------------------------------------------------ projection */

  private smooth(r: Pts, k: number): void {
    const n = this.n
    const t = Float64Array.from(r)
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n
      const b = (i + 1) % n
      r[2 * i] = t[2 * i] + k * ((t[2 * a] + t[2 * b]) / 2 - t[2 * i])
      r[2 * i + 1] = t[2 * i + 1] + k * ((t[2 * a + 1] + t[2 * b + 1]) / 2 - t[2 * i + 1])
    }
  }

  /** Equal arc-length resampling, keeping point 0 where it is. */
  private resample(r: Pts): void {
    const n = this.n
    const len = new Float64Array(n + 1)
    for (let i = 1; i <= n; i++) {
      const a = i - 1
      const b = i % n
      len[i] = len[a] + Math.hypot(r[2 * b] - r[2 * a], r[2 * b + 1] - r[2 * a + 1])
    }
    const tot = len[n]
    const o = new Float64Array(n * 2)
    let j = 0
    for (let k = 0; k < n; k++) {
      const tg = (k * tot) / n
      while (j < n - 1 && len[j + 1] < tg) j++
      const b = (j + 1) % n
      const u = (tg - len[j]) / (len[j + 1] - len[j] || 1)
      o[2 * k] = r[2 * j] + (r[2 * b] - r[2 * j]) * u
      o[2 * k + 1] = r[2 * j + 1] + (r[2 * b + 1] - r[2 * j + 1]) * u
    }
    r.set(o)
  }

  private recentre(r: Pts): void {
    const [cx, cy] = polyCentroid(r, this.n)
    for (let i = 0; i < this.n; i++) {
      r[2 * i] -= cx
      r[2 * i + 1] -= cy
    }
  }

  private scaleToArea(r: Pts): void {
    const f = Math.sqrt(this.area0 / Math.max(1e-9, polyArea(r, this.n)))
    for (let i = 0; i < this.n * 2; i++) r[i] *= f
  }

  private clampRadius(r: Pts): boolean {
    let changed = false
    for (let i = 0; i < this.n; i++) {
      const d = Math.hypot(r[2 * i], r[2 * i + 1]) || 1e-9
      const m = Math.min(this.lim.rMax, Math.max(this.lim.rMin, d))
      if (m !== d) {
        r[2 * i] *= m / d
        r[2 * i + 1] *= m / d
        changed = true
      }
    }
    return changed
  }

  /** Round off vertices that turn too sharply (curvature limit). */
  private relaxBend(r: Pts): boolean {
    const n = this.n
    let any = false
    for (let pass = 0; pass < 10; pass++) {
      let bad = false
      const t = Float64Array.from(r)
      for (let i = 0; i < n; i++) {
        const p = (i + n - 1) % n
        const q = (i + 1) % n
        const e1x = t[2 * i] - t[2 * p]
        const e1y = t[2 * i + 1] - t[2 * p + 1]
        const e2x = t[2 * q] - t[2 * i]
        const e2y = t[2 * q + 1] - t[2 * i + 1]
        const turn = Math.abs(Math.atan2(e1x * e2y - e1y * e2x, e1x * e2x + e1y * e2y))
        if (turn > this.lim.maxTurn * 0.92) {
          bad = true
          any = true
          for (const j of [p, i, q]) {
            const a = (j + n - 1) % n
            const b = (j + 1) % n
            r[2 * j] = t[2 * j] + 0.55 * ((t[2 * a] + t[2 * b]) / 2 - t[2 * j])
            r[2 * j + 1] = t[2 * j + 1] + 0.55 * ((t[2 * a + 1] + t[2 * b + 1]) / 2 - t[2 * j + 1])
          }
        }
      }
      if (!bad) break
    }
    return any
  }

  /** Project an arbitrary closed polyline into the legal set (smooth, equal spacing, area, radius, bending). */
  project(r: Pts): void {
    this.smooth(r, 0.14)
    this.resample(r)
    for (let it = 0; it < 6; it++) {
      this.recentre(r)
      this.scaleToArea(r)
      const c1 = this.clampRadius(r)
      const c2 = this.relaxBend(r)
      if (!c1 && !c2) break
    }
    this.recentre(r)
    this.scaleToArea(r)
  }

  /* ------------------------------------------------------------------ rules */

  check(r: ArrayLike<number>): ContourCheck {
    const n = this.n
    const L = this.lim
    const area = polyArea(r, n)
    const stretch = perimeter(r, n) / this.perim0
    const turn = maxTurning(r, n)
    const [cx, cy] = polyCentroid(r, n)
    let rmin = Infinity
    let rmax = 0
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(r[2 * i] - cx, r[2 * i + 1] - cy)
      rmin = Math.min(rmin, d)
      rmax = Math.max(rmax, d)
    }
    const hull = hullArea(r, n)
    const solidity = hull > 0 ? area / hull : 0
    const base = { area: area / this.area0, stretch, turn, rMin: rmin, rMax: rmax, solidity }
    const fail = (reason: string): ContourCheck => ({ ok: false, reason, ...base })
    for (let i = 0; i < n * 2; i++) if (!Number.isFinite(r[i])) return fail('nan')
    if (Math.abs(area / this.area0 - 1) > L.areaTol) return fail('area')
    if (stretch < L.minStretch || stretch > L.maxStretch) return fail('stretch')
    if (turn > L.maxTurn * 1.05) return fail('bend')
    if (rmin < L.rMin * 0.97 || rmax > L.rMax * 1.03) return fail('radius')
    if (solidity < L.minSolidity) return fail('solidity')
    if (selfIntersects(r, n)) return fail('intersect')
    for (const sx of [-1, 1]) {
      for (const [ox, oy] of [[sx * EYES.x - EYES.hw, EYES.y - EYES.hh], [sx * EYES.x + EYES.hw, EYES.y - EYES.hh], [sx * EYES.x - EYES.hw, EYES.y + EYES.hh], [sx * EYES.x + EYES.hw, EYES.y + EYES.hh]]) {
        const x = cx + ox
        const y = cy + oy
        if (!pointInPoly(r, n, x, y) || distToPoly(r, n, x, y) < L.eyeMargin) return fail('eyes')
      }
    }
    return { ok: true, reason: '', ...base }
  }

  /* ------------------------------------------------------------------ pulling */

  /** Start a pull at vertex `i` (pointer pick: the nearest vertex). */
  grab(i: number): void {
    const k = ((i % this.n) + this.n) % this.n
    this.g = [this.rest[2 * k], this.rest[2 * k + 1]]
    this.grabbed = true
  }
  release(): void {
    this.grabbed = false
  }

  /** Nearest rest vertex to a point (rest space) and its distance. */
  nearest(x: number, y: number): [number, number] {
    let b = 0
    let bd = Infinity
    for (let i = 0; i < this.n; i++) {
      const d = Math.hypot(this.rest[2 * i] - x, this.rest[2 * i + 1] - y)
      if (d < bd) {
        bd = d
        b = i
      }
    }
    return [b, bd]
  }
  inside(x: number, y: number): boolean {
    return pointInPoly(this.rest, this.n, x, y)
  }

  private applyPull(src: Pts, dx: number, dy: number): Pts {
    const o = Float64Array.from(src)
    const s2 = 2 * this.lim.sigma * this.lim.sigma
    for (let i = 0; i < this.n; i++) {
      const ex = src[2 * i] - this.g[0]
      const ey = src[2 * i + 1] - this.g[1]
      const w = Math.exp(-(ex * ex + ey * ey) / s2)
      o[2 * i] += dx * w
      o[2 * i + 1] += dy * w
    }
    this.project(o)
    return o
  }

  private tryMove(dx: number, dy: number): boolean {
    let k = 1
    for (let a = 0; a < 7; a++) {
      const cand = this.applyPull(this.rest, dx * k, dy * k)
      if (this.check(cand).ok) {
        // the grab handle stays glued to the surface: it follows the vertex it holds, not the (clipped) pointer
        const [hi] = this.nearest(this.g[0], this.g[1])
        const hx = cand[2 * hi] - this.rest[2 * hi]
        const hy = cand[2 * hi + 1] - this.rest[2 * hi + 1]
        this.rest.set(cand)
        this.g[0] += hx
        this.g[1] += hy
        this.pulled += Math.hypot(dx, dy) * k
        if (k < 1) this.clipped++
        return true
      }
      k *= 0.5
    }
    this.rejected++
    return false
  }

  /** Drag the grabbed point by (dx, dy) (rest-radius units). Large moves are subdivided. Returns the fraction applied. */
  drag(dx: number, dy: number): boolean {
    const len = Math.hypot(dx, dy)
    if (len < 1e-6) return true
    const steps = Math.max(1, Math.ceil(len / 0.06))
    let ok = true
    for (let s = 0; s < steps; s++) ok = this.tryMove(dx / steps, dy / steps) && ok
    return ok
  }

  /** Keyboard anchors: 8 evenly spaced vertices. */
  static readonly ANCHORS = 8
  anchorVertex(k: number): number {
    const m = ((k % Contour.ANCHORS) + Contour.ANCHORS) % Contour.ANCHORS
    return Math.round((m * this.n) / Contour.ANCHORS) % this.n
  }
  /** Move an anchor point by a nudge (one arrow press). */
  nudge(k: number, dx: number, dy: number): boolean {
    this.grab(this.anchorVertex(k))
    const ok = this.drag(dx, dy)
    this.release()
    return ok
  }

  /** Re-centre the rest shape (and the drawn one with it) on its centroid. */
  recenter(): [number, number] {
    const [cx, cy] = polyCentroid(this.rest, this.n)
    for (let i = 0; i < this.n; i++) {
      this.rest[2 * i] -= cx
      this.rest[2 * i + 1] -= cy
      this.disp[2 * i] -= cx
      this.disp[2 * i + 1] -= cy
    }
    return [cx, cy]
  }

  /** Mean radial deviation of the rest shape from the unit circle (0 = the original round Pet). */
  deviation(): number {
    let s = 0
    for (let i = 0; i < this.n; i++) s += Math.abs(Math.hypot(this.rest[2 * i], this.rest[2 * i + 1]) - 1)
    return s / this.n
  }
  isDefault(): boolean {
    return this.deviation() < 0.02
  }

  /* ------------------------------------------------------------------ elastic display */

  /** Advance the drawn contour toward the rest shape. Reduced motion snaps (no overshoot). */
  step(dt: number, reduced = false): void {
    const m = this.n * 2
    if (reduced || dt <= 0) {
      if (reduced) {
        this.disp.set(this.rest)
        this.vel.fill(0)
      }
      return
    }
    const sub = Math.min(12, Math.max(1, Math.ceil(dt * 240)))
    const h = Math.min(dt, 0.05) / sub
    for (let k = 0; k < sub; k++) {
      for (let i = 0; i < m; i++) {
        this.vel[i] += (this.K * (this.rest[i] - this.disp[i]) - this.D * this.vel[i]) * h
        this.disp[i] += this.vel[i] * h
      }
    }
    // the drawn shape never crosses itself: if the overshoot would, ease it back toward the (legal) rest shape
    if (selfIntersects(this.disp, this.n)) {
      for (let i = 0; i < m; i++) {
        this.disp[i] = this.rest[i] + (this.disp[i] - this.rest[i]) * 0.4
        this.vel[i] *= 0.4
      }
      this.clipped++
    }
  }

  /** Kick the drawn shape (an elastic wobble that settles back): radial impulse along the contour normals. */
  wobble(amp: number): void {
    for (let i = 0; i < this.n; i++) {
      const a = (i / this.n) * Math.PI * 2
      const f = amp * Math.cos(a * 2)
      this.vel[2 * i] += Math.cos(a) * f
      this.vel[2 * i + 1] += Math.sin(a) * f
    }
  }
}

/* ------------------------------------------------------------------ proximity micro-deformation */

export interface ProximitySource {
  /** Direction from the body to the source (any length, y up) and distance in rest radii. */
  dx: number
  dy: number
  /** 0..1 how strongly it acts (already distance-weighted). */
  strength: number
  /** +1 bulge toward the source, -1 dent (a poke / repel). */
  sign: 1 | -1
}

/**
 * Small, area-preserving deformation of a drawn contour toward / away from nearby bodies and the pointer.
 * `out` receives the deformed points (may alias `src`). Amplitude is capped (default 0.07 of the radius).
 */
export function proximityDeform(src: ArrayLike<number>, out: Pts, n: number, area0: number, sources: ReadonlyArray<ProximitySource>, maxAmp = 0.07): void {
  for (let i = 0; i < n; i++) {
    const p = (i + n - 1) % n
    const q = (i + 1) % n
    let nx = src[2 * q + 1] - src[2 * p + 1]
    let ny = -(src[2 * q] - src[2 * p])
    const l = Math.hypot(nx, ny) || 1
    nx /= l
    ny /= l
    let off = 0
    for (const s of sources) {
      const sl = Math.hypot(s.dx, s.dy) || 1
      const c = (nx * s.dx + ny * s.dy) / sl
      // the facing side swells (or dents); the far side gives a little, so the body leans instead of just growing
      off += s.sign * s.strength * (c > 0 ? c * c : -0.35 * c * c)
    }
    off = Math.max(-maxAmp, Math.min(maxAmp, off * maxAmp))
    out[2 * i] = src[2 * i] + nx * off
    out[2 * i + 1] = src[2 * i + 1] + ny * off
  }
  const [cx, cy] = polyCentroid(out, n)
  const f = Math.sqrt(area0 / Math.max(1e-9, polyArea(out, n)))
  for (let i = 0; i < n; i++) {
    out[2 * i] = cx + (out[2 * i] - cx) * f
    out[2 * i + 1] = cy + (out[2 * i + 1] - cy) * f
  }
}
