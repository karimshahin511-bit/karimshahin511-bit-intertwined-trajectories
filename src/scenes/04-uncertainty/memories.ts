/**
 * Overthinking: nostalgic memories of the previous connection, as coloured light fragments around the Pet.
 *
 * Each fragment is recognisable by the colour AND the optical pattern of one earlier moment (never by text):
 *  - encounter: the other's violet field in the crowd (Genesis): a wide accent-coloured halo around a pale violet core;
 *  - curiosity: the other's personal space (Curiosity): a ring of lilac beads around a soft blue glow;
 *  - follow:    following the other (Curiosity -> Following): a short arc of light, bright head, fading tail;
 *  - orbit:     the shared orbit (Connection): two lights, blue and violet, opposite on one small ellipse, shared pink light inside;
 *  - weave:     the threads of light (Connection): two strands, pale blue and pale violet, braided;
 *  - own:       the Pet's own light (the colour the player chose) with the other's accent glowing around it.
 *
 * They come and go as brief afterimages: a slow fade in (ghosts converge onto the memory), a short stay with a slow drift
 * (two lagging ghosts trail it), a slow fade out, then they recur elsewhere. Brightness only ever changes slowly (fades of
 * >= 1.2 s, no flashing, WCAG 2.3.1). At most MAX_VISIBLE at once. The player can dissipate one (tap) or drag it off; most
 * come back after a few seconds, so they can never all be removed. Reduced motion: no drift, no ghosts, plain crossfades.
 *
 * Pure state + drawing through the GlowLayer `put`; the scene owns input and completion.
 */
import type { Rng } from '../../motion/rng'

export type MemoryKind = 'encounter' | 'curiosity' | 'follow' | 'orbit' | 'weave' | 'own'
export const MEMORY_KINDS: MemoryKind[] = ['encounter', 'curiosity', 'orbit', 'own', 'weave', 'follow']

type Phase = 'idle' | 'in' | 'hold' | 'out' | 'dispel' | 'away'

export interface Memory {
  kind: MemoryKind
  phase: Phase
  /** Time spent in the current phase (s). */
  t: number
  /** Duration of the current phase (s). */
  dur: number
  x: number
  y: number
  vx: number
  vy: number
  /** Two afterimages lagging behind (ghosts). */
  gx: [number, number]
  gy: [number, number]
  /** 0..1 visibility (eased envelope of the phase). */
  vis: number
  /** 0..1 dissipation progress (dispel phase). */
  scatter: number
  /** Direction the fragment is dissipated / dragged off. */
  dx: number
  dy: number
  rot: number
  /** Comes back after it was dispelled (most do). */
  returning: boolean
  held: boolean
}

export const MAX_VISIBLE = 5
const FADE_IN = 1.6
const FADE_OUT = 1.9
const DISPEL = 1.1
const SIZE = 170

export interface Rect {
  x0: number
  x1: number
  y0: number
  y1: number
}

export interface MemoryArea {
  pet: { x: number; y: number }
  bounds: Rect
  /** Clear radius kept around the Pet (Figma px). */
  rMin: number
  rMax: number
  /** Figma-px rect kept clear of the fragments' bright cores (the narrative copy), or null when there is none. */
  avoid?: () => Rect | null
  /**
   * The stage's horizontal compression (portrait stages draw x offsets from the centre at `compress`). The clear radius
   * around the Pet and the spacing between fragments are kept as seen, so on a phone they do not crowd into its aura.
   */
  compress?: () => number
}

/** Clearance (Figma px) between the copy and a fragment's centre: its bright core never sits behind the text. */
const COPY_CLEAR = 95

/** The avoid rect grown by COPY_CLEAR, or null. */
function clearZone(area: MemoryArea): Rect | null {
  const r = area.avoid?.()
  return r ? { x0: r.x0 - COPY_CLEAR, x1: r.x1 + COPY_CLEAR, y0: r.y0 - COPY_CLEAR, y1: r.y1 + COPY_CLEAR } : null
}
const inside = (r: Rect, x: number, y: number) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1

export interface MemoryColours {
  own: string
  accent: string
}

type Put = (x: number, y: number, size: number, alpha: number, color?: string) => void

const smooth = (u: number) => {
  const x = Math.min(1, Math.max(0, u))
  return x * x * (3 - 2 * x)
}

export class MemoryField {
  readonly list: Memory[]
  dispelled = 0
  returned = 0

  private rng: Rng
  private area: MemoryArea

  constructor(rng: Rng, area: MemoryArea) {
    this.rng = rng
    this.area = area
    // staggered first appearances: the thoughts accumulate instead of arriving at once
    this.list = MEMORY_KINDS.map((kind, i) => ({
      kind,
      phase: 'idle' as Phase,
      t: 0,
      dur: 0.8 + i * 1.15 + rng.next() * 0.5,
      x: area.pet.x,
      y: area.pet.y,
      vx: 0,
      vy: 0,
      gx: [area.pet.x, area.pet.x] as [number, number],
      gy: [area.pet.y, area.pet.y] as [number, number],
      vis: 0,
      scatter: 0,
      dx: 1,
      dy: 0,
      rot: rng.next() * Math.PI * 2,
      returning: false,
      held: false,
    }))
  }

  /** Fragments currently on screen (fading in, staying, fading out or dissipating). */
  get visible(): number {
    return this.list.filter((m) => m.phase === 'in' || m.phase === 'hold' || m.phase === 'out' || m.phase === 'dispel').length
  }

  /** Indices of fragments that can be touched (on screen and not already dissipating). */
  touchable(): number[] {
    const out: number[] = []
    this.list.forEach((m, i) => {
      if ((m.phase === 'in' || m.phase === 'hold' || m.phase === 'out') && m.vis > 0.25) out.push(i)
    })
    return out
  }

  private place(m: Memory): void {
    const { pet, bounds, rMin, rMax } = this.area
    const zone = clearZone(this.area)
    const c = Math.max(0.2, this.area.compress?.() ?? 1)
    let best = { x: pet.x + rMax, y: pet.y, score: -Infinity }
    for (let k = 0; k < 10; k++) {
      const a = this.rng.next() * Math.PI * 2
      const r = rMin + (rMax - rMin) * (0.25 + 0.75 * this.rng.next())
      const x = Math.min(bounds.x1, Math.max(bounds.x0, pet.x + (Math.cos(a) * r * 1.35) / c))
      const y = Math.min(bounds.y1, Math.max(bounds.y0, pet.y + Math.sin(a) * r * 0.85))
      // keep a little room from the others, but allow some overlap (overlapping ghosts)
      let near = Infinity
      for (const o of this.list) if (o !== m && o.vis > 0.05) near = Math.min(near, Math.hypot((o.x - x) * c, o.y - y))
      // never behind the copy (legibility first; the drift below keeps it out too)
      const score = Math.min(near, 260) + this.rng.next() * 40 - (zone && inside(zone, x, y) ? 1e4 : 0)
      if (score > best.score) best = { x, y, score }
    }
    m.x = best.x
    m.y = best.y
    // a slow drift, mostly tangential around the Pet (thoughts circling)
    const ax = m.x - pet.x
    const ay = m.y - pet.y
    const d = Math.hypot(ax, ay) || 1
    const sp = 9 + this.rng.next() * 8
    const sgn = this.rng.next() < 0.5 ? -1 : 1
    m.vx = (-ay / d) * sp * sgn + (ax / d) * 3
    m.vy = (ax / d) * sp * sgn + (ay / d) * 3
    // ghosts start displaced and converge onto the memory as it forms (an afterimage resolving)
    const ga = this.rng.next() * Math.PI * 2
    m.gx = [m.x + Math.cos(ga) * 46, m.x - Math.cos(ga) * 70]
    m.gy = [m.y + Math.sin(ga) * 46, m.y - Math.sin(ga) * 70]
    m.rot = this.rng.next() * Math.PI * 2
  }

  private enter(m: Memory, phase: Phase, dur: number): void {
    m.phase = phase
    m.t = 0
    m.dur = dur
  }

  update(dt: number, reduced: boolean): void {
    const { pet, bounds, rMin } = this.area
    const zone = clearZone(this.area)
    const c = Math.max(0.2, this.area.compress?.() ?? 1)
    for (const m of this.list) {
      m.t += dt
      switch (m.phase) {
        case 'idle':
        case 'away':
          if (m.t >= m.dur && this.visible < MAX_VISIBLE) {
            if (m.phase === 'away') this.returned++
            this.place(m)
            m.scatter = 0
            m.returning = false
            this.enter(m, 'in', FADE_IN)
          }
          break
        case 'in':
          m.vis = smooth(m.t / m.dur)
          if (m.t >= m.dur) this.enter(m, 'hold', 2.8 + this.rng.next() * 2.6)
          break
        case 'hold':
          m.vis = 1
          if (m.t >= m.dur && !m.held) this.enter(m, 'out', FADE_OUT)
          break
        case 'out':
          m.vis = 1 - smooth(m.t / m.dur)
          if (m.t >= m.dur) {
            m.vis = 0
            this.enter(m, 'idle', 0.6 + this.rng.next() * 2.4)
          }
          break
        case 'dispel':
          m.scatter = smooth(m.t / m.dur)
          m.vis = (1 - m.scatter) * (1 - m.scatter)
          if (m.t >= m.dur) {
            m.vis = 0
            // most return after a while: they cannot all be removed
            this.enter(m, 'away', m.returning ? 4.5 + this.rng.next() * 3.5 : 12 + this.rng.next() * 5)
          }
          break
      }
      if (m.vis <= 0 || m.held) continue
      if (!reduced && m.phase !== 'dispel') {
        m.x += m.vx * dt
        m.y += m.vy * dt
        // stay in the band around the Pet (as seen), inside the frame
        const ax = (m.x - pet.x) * c
        const ay = m.y - pet.y
        const d = Math.hypot(ax, ay) || 1
        if (d < rMin) {
          m.x = pet.x + (ax / d) * (rMin / c)
          m.y = pet.y + (ay / d) * rMin
        }
        m.x = Math.min(bounds.x1, Math.max(bounds.x0, m.x))
        m.y = Math.min(bounds.y1, Math.max(bounds.y0, m.y))
        if (zone && inside(zone, m.x, m.y)) {
          // drifting toward the copy: slide along its edge (out by the shortest way) instead of passing behind the text
          const out = [m.x - zone.x0, zone.x1 - m.x, m.y - zone.y0, zone.y1 - m.y]
          const k = out.indexOf(Math.min(...out))
          if (k === 0) m.x = zone.x0
          else if (k === 1) m.x = zone.x1
          else if (k === 2) m.y = zone.y0
          else m.y = zone.y1
        }
      }
      if (!reduced && m.phase === 'dispel') {
        // carried off the way it was dismissed
        m.x += m.dx * 150 * dt * (1 - m.scatter)
        m.y += m.dy * 150 * dt * (1 - m.scatter)
      }
    }
    // the ghosts follow at two lags (always, so they are in place if motion is allowed again)
    for (const m of this.list) {
      const k0 = 1 - Math.exp(-1.6 * dt)
      const k1 = 1 - Math.exp(-0.8 * dt)
      m.gx[0] += (m.x - m.gx[0]) * k0
      m.gy[0] += (m.y - m.gy[0]) * k0
      m.gx[1] += (m.gx[0] - m.gx[1]) * k1
      m.gy[1] += (m.gy[0] - m.gy[1]) * k1
    }
  }

  /**
   * Nearest touchable fragment within `r` of (x, y), with its distance. Distances are measured as seen (x scaled by the
   * stage's `compress`), so the hit area stays round and >= 44 CSS px on portrait stages too.
   */
  hit(x: number, y: number, r: number, compress = 1): { i: number; d: number } {
    let i = -1
    let bd = r
    for (const k of this.touchable()) {
      const m = this.list[k]
      const d = Math.hypot((m.x - x) * compress, m.y - y)
      if (d < bd) {
        bd = d
        i = k
      }
    }
    return { i, d: bd }
  }

  grab(i: number): void {
    const m = this.list[i]
    if (!m) return
    m.held = true
    if (m.phase === 'out' || m.phase === 'in') {
      // holding a fading memory keeps it: it is fully present while held
      m.vis = Math.max(m.vis, 0.6)
      this.enter(m, 'hold', 0.5)
    }
  }

  dragTo(i: number, x: number, y: number): void {
    const m = this.list[i]
    if (!m) return
    const { bounds } = this.area
    m.x = Math.min(bounds.x1 + 80, Math.max(bounds.x0 - 80, x))
    m.y = Math.min(bounds.y1 + 80, Math.max(bounds.y0 - 80, y))
  }

  /**
   * Dissipate fragment i (tap) or carry it off along (dx, dy) (drag / keyboard). Returns false if it could not be.
   * `letGo` (a flick): the memory is let go for good and does not come back.
   */
  dispel(i: number, dx = 0, dy = 0, letGo = false): boolean {
    const m = this.list[i]
    if (!m || m.phase === 'dispel' || m.phase === 'idle' || m.phase === 'away') return false
    m.held = false
    let ux = dx
    let uy = dy
    if (Math.hypot(ux, uy) < 1e-3) {
      // a tap: it scatters away from the Pet
      ux = m.x - this.area.pet.x
      uy = m.y - this.area.pet.y
    }
    const l = Math.hypot(ux, uy) || 1
    m.dx = ux / l
    m.dy = uy / l
    m.returning = letGo ? false : this.dispelled % 3 !== 2 // two of every three come back soon; a flicked one never
    m.vis = Math.max(m.vis, 0.5)
    this.dispelled++
    this.enter(m, 'dispel', DISPEL)
    return true
  }

  release(i: number): void {
    const m = this.list[i]
    if (m) m.held = false
  }

  /** Draw every fragment (and its ghosts). `compress` keeps the patterns round on portrait stages. */
  draw(put: Put, opts: { t: number; compress: number; reduced: boolean; colours: MemoryColours; hot: number }): void {
    const { t, compress, reduced, colours, hot } = opts
    this.list.forEach((m, i) => {
      if (m.vis <= 0.004) return
      const a = m.vis * (i === hot ? 1.25 : 1)
      const grow = 1 + 0.6 * m.scatter
      const rot = reduced ? m.rot : m.rot + t * 0.35
      if (!reduced && m.phase !== 'dispel') {
        // two overlapping afterimages, fainter and a little larger
        drawPattern(put, m.kind, m.gx[1], m.gy[1], SIZE * 1.12, a * 0.16, rot - 0.5, t, compress, colours, 0, reduced)
        drawPattern(put, m.kind, m.gx[0], m.gy[0], SIZE * 1.05, a * 0.3, rot - 0.25, t, compress, colours, 0, reduced)
      }
      drawPattern(put, m.kind, m.x, m.y, SIZE * grow, a * 0.8, rot, t, compress, colours, m.scatter, reduced)
      if (i === hot) put(m.x, m.y, SIZE * 0.32, 0.22 * m.vis, '#ffffff')
    })
  }

  /** Plain data for the rewind history. */
  snapshot(): { list: Memory[]; dispelled: number; returned: number } {
    return { list: this.list.map((m) => ({ ...m, gx: [...m.gx] as [number, number], gy: [...m.gy] as [number, number] })), dispelled: this.dispelled, returned: this.returned }
  }

  restore(s: { list: Memory[]; dispelled: number; returned: number }): void {
    s.list.forEach((m, i) => Object.assign(this.list[i], m, { gx: [...m.gx], gy: [...m.gy], held: false }))
    this.dispelled = s.dispelled
    this.returned = s.returned
  }
}

/**
 * One fragment's optical pattern at (x, y). `sc` (0..1) spreads it apart as it dissipates. Local offsets are divided by
 * `compress` horizontally so rings stay round where the stage compresses x (portrait).
 */
function drawPattern(put: Put, kind: MemoryKind, x: number, y: number, S: number, A: number, rot: number, t: number, compress: number, c: MemoryColours, sc: number, reduced: boolean): void {
  if (A <= 0.003) return
  const cx = 1 / Math.max(0.2, compress)
  const spread = 1 + 0.9 * sc
  const at = (ox: number, oy: number, size: number, alpha: number, col: string) => put(x + ox * spread * cx, y + oy * spread, size, alpha, col)
  // a slow breath (0.2 Hz): size only, never a flicker of brightness
  const br = reduced ? 1 : 1 + 0.05 * Math.sin(t * 1.25 + rot)
  switch (kind) {
    case 'encounter': {
      at(0, 0, S * 1.55 * br, 0.3 * A, c.accent)
      at(0, 0, S * 0.5 * br, 0.4 * A, '#f1e6ff')
      break
    }
    case 'curiosity': {
      at(0, 0, S * 0.36, 0.34 * A, '#a9c7e8')
      const n = 14
      const r = S * 0.44 * br
      for (let k = 0; k < n; k++) {
        const th = rot + (k / n) * Math.PI * 2
        at(Math.cos(th) * r, Math.sin(th) * r, 22, 0.5 * A, '#b9a7ff')
      }
      break
    }
    case 'follow': {
      const n = 10
      for (let k = 0; k < n; k++) {
        const u = k / (n - 1)
        const th = rot + u * 1.6
        const r = S * 0.5
        const ox = Math.cos(th) * r - Math.cos(rot + 0.8) * r
        const oy = Math.sin(th) * r * 0.6 - Math.sin(rot + 0.8) * r * 0.6
        at(ox, oy, 16 + 26 * u, (0.12 + 0.55 * u * u) * A, u > 0.85 ? '#f1e6ff' : u > 0.4 ? c.accent : '#e6c8ff')
      }
      break
    }
    case 'orbit': {
      at(0, 0, S * 0.45, 0.14 * A, '#ffd9f0')
      const r = S * 0.46
      const n = 18
      for (let k = 0; k < n; k++) {
        const th = (k / n) * Math.PI * 2
        at(Math.cos(th) * r, Math.sin(th) * r * 0.8, 12, 0.2 * A, '#bfe6e0')
      }
      const th = rot * 1.4
      at(Math.cos(th) * r, Math.sin(th) * r * 0.8, 50, 0.6 * A, '#8fb4ff')
      at(-Math.cos(th) * r, -Math.sin(th) * r * 0.8, 50, 0.6 * A, '#a98cff')
      break
    }
    case 'weave': {
      const n = 12
      const w = S * 1.1
      const ca = Math.cos(rot * 0.3)
      const sa = Math.sin(rot * 0.3)
      for (let k = 0; k < n; k++) {
        const u = k / (n - 1) - 0.5
        const ph = u * Math.PI * 2.2 + (reduced ? 0 : t * 0.9)
        const along = u * w
        const env = Math.cos(u * Math.PI) // strands taper at the ends
        for (const s of [1, -1]) {
          const off = Math.sin(ph) * 26 * s
          at(along * ca - off * sa, along * sa + off * ca, 18 + 8 * env, (0.18 + 0.32 * env) * A, s > 0 ? '#cfe0ff' : '#e1d4ff')
        }
      }
      break
    }
    case 'own': {
      at(0, 0, S * 1.2 * br, 0.26 * A, c.accent)
      at(0, 0, S * 0.75 * br, 0.3 * A, c.own)
      at(0, 0, S * 0.3, 0.3 * A, c.own)
      break
    }
  }
}
