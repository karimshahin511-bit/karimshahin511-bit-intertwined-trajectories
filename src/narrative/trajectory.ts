/**
 * Helpers to turn an authored polyline (the Figma graph lines) into a frame-space path for the AffectMover
 * (src/motion/affect): slice by arc length, fit to a rectangle. `makeSampler` is a light arc-length sampler for the Graph World.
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
