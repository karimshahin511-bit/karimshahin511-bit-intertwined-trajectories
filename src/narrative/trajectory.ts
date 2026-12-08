/**
 * Arc-length sampling of an authored polyline (stand-in for the motion engineer's AffectMover path sampling).
 * INTEGRATE(motion): replace `makeSampler` + `followLag` with AffectMover / the path sampler from src/motion/affect when it
 * lands; callers only use `at(u)` (u = arc-length fraction 0..1) and `lag(t)`.
 */
export interface Pt {
  x: number
  y: number
}
export interface Sample extends Pt {
  tx: number
  ty: number
}
export interface Sampler {
  length: number
  at(u: number): Sample
}

export function makeSampler(pts: Pt[]): Sampler {
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  const length = cum[cum.length - 1] || 1
  return {
    length,
    at(u: number): Sample {
      const d = Math.min(1, Math.max(0, u)) * length
      let lo = 0
      let hi = cum.length - 1
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1
        if (cum[mid] <= d) lo = mid
        else hi = mid
      }
      const seg = cum[hi] - cum[lo] || 1
      const k = (d - cum[lo]) / seg
      const a = pts[lo]
      const b = pts[hi]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const n = Math.hypot(dx, dy) || 1
      return { x: a.x + dx * k, y: a.y + dy * k, tx: dx / n, ty: dy / n }
    },
  }
}

/** The part of a polyline between two arc-length fractions. */
export function slicePolyline(pts: Pt[], a: number, b: number): Pt[] {
  const s = makeSampler(pts)
  const out: Pt[] = []
  const n = 48
  for (let i = 0; i <= n; i++) {
    const p = s.at(a + ((b - a) * i) / n)
    out.push({ x: p.x, y: p.y })
  }
  return out
}

/** Fit points into a rectangle (each axis stretched to fill it: the path's irregular character is kept). */
export function fitToRect(pts: Pt[], r: { x: number; y: number; w: number; h: number }): Pt[] {
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  for (const p of pts) {
    x0 = Math.min(x0, p.x)
    x1 = Math.max(x1, p.x)
    y0 = Math.min(y0, p.y)
    y1 = Math.max(y1, p.y)
  }
  const sx = x1 - x0 > 1e-6 ? r.w / (x1 - x0) : 0
  const sy = y1 - y0 > 1e-6 ? r.h / (y1 - y0) : 0
  return pts.map((p) => ({ x: r.x + (sx ? (p.x - x0) * sx : r.w / 2), y: r.y + (sy ? (p.y - y0) * sy : r.h / 2) }))
}

/**
 * Irregular progress of the leader along its path: a base pace with bounded, deterministic surges and hesitations.
 * Returns u in 0..1 for time t (s) over `duration` seconds; monotonic.
 */
export function leaderProgress(t: number, duration: number): number {
  const x = Math.min(1, Math.max(0, t / duration))
  // monotonic wobble: x + a*sin(2*pi*k*x)/(2*pi*k) keeps the derivative >= 1 - a > 0
  const a = 0.55
  return Math.min(1, x + (a * Math.sin(2 * Math.PI * 2.5 * x)) / (2 * Math.PI * 2.5) + (0.35 * Math.sin(2 * Math.PI * 4.5 * x + 1)) / (2 * Math.PI * 4.5) * 0.5)
}

/** How far behind the leader (arc-length fraction) the follower is at time t: starts apart, closes to 0 at `catchAt` s. */
export function followLag(t: number, catchAt: number, start = 0.3): number {
  const x = Math.min(1, Math.max(0, t / catchAt))
  const e = 1 - (1 - x) * (1 - x) * (1 - x) // ease-out: closes fast then settles gently
  return start * (1 - e)
}
