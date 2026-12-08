/**
 * The continuous trajectory of the opening flight (ported from the GlowLab prototype) as pure, deterministic data:
 * a Catmull-Rom + Gaussian smoothed path, an arc-length table, the head's speed profile, the stars it ignites and the two
 * pre-integrated critically damped spring cameras (CAM pans up with the head, TRK follows it into the final bend).
 * Same inputs => identical tables on every machine and every frame rate, so the camera never jitters or drifts.
 *
 * Coordinates are the prototype's canvas space (W x H, y down); `flightToFigma` maps them into our 1440x900 frame.
 */

export const FLIGHT_W = 1027
export const FLIGHT_H = 969

const cl = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const lerp = (a: number, b: number, p: number) => a + (b - a) * p
export const seg = (t: number, a: number, b: number) => cl((t - a) / (b - a))
export const oExpo = (p: number) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p))
export const oQuart = (p: number) => 1 - Math.pow(1 - p, 4)
export const ioCub = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2)
export const iCub = (p: number) => p * p * p
export const oBack = (p: number) => {
  const c = 1.9
  return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2)
}
export const iBack = (p: number) => {
  const c = 1.6
  return (c + 1) * p * p * p - c * p * p
}
export const oElastic = (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 : Math.pow(2, -9 * p) * Math.sin(((p * 10 - 0.75) * (2 * Math.PI)) / 3.2) + 1)

type P2 = [number, number]

export interface Polyline {
  p: P2[]
  l: number[]
  L: number
}

const CONTROL: P2[] = [
  [513.5, 1392], [513.5, 1270], [513.5, 1140], [506, 1050], [482, 975], [440, 895], [411, 842], [361, 752], [331, 732], [140, 692],
  [100, 662], [60, 582], [30, 431], [50, 371], [90, 321], [130, 301], [200, 321], [261, 351], [321, 351], [391, 311], [451, 301],
  [521, 311], [602, 297], [638, 291], [658, 311], [662, 341], [646, 381], [658, 415], [692, 427], [752, 401], [792, 397], [842, 425],
  [893, 467], [943, 477], [1027, 445], [1090, 422],
]
export const STAR_POINTS: P2[] = [[121.5, 678.5], [62.5, 374.5], [253.5, 343.5], [651.5, 300.5], [862.5, 463.5]]

/** Catmull-Rom -> dense polyline, resampled every 3 units, then two Gaussian passes (sigma ~ 22 units). */
export function smoothPath(pts: ReadonlyArray<P2>, steps: number): Polyline {
  const out: P2[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[i + 2] || p2
    for (let s = 0; s < steps; s++) {
      const u = s / steps
      const u2 = u * u
      const u3 = u2 * u
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3),
      ])
    }
  }
  out.push(pts[pts.length - 1])
  const st = 3
  const rs: P2[] = [out[0]]
  let acc = 0
  for (let i = 1; i < out.length; i++) {
    let a = out[i - 1]
    const b = out[i]
    let sg = Math.hypot(b[0] - a[0], b[1] - a[1])
    while (acc + sg >= st) {
      const u = (st - acc) / sg
      a = [lerp(a[0], b[0], u), lerp(a[1], b[1], u)]
      rs.push(a)
      sg = Math.hypot(b[0] - a[0], b[1] - a[1])
      acc = 0
    }
    acc += sg
  }
  rs.push(out[out.length - 1])
  let cur = rs
  const sg = 7.5
  const R = 22
  const wt: number[] = []
  for (let k = -R; k <= R; k++) wt.push(Math.exp((-k * k) / (2 * sg * sg)))
  for (let pass = 0; pass < 2; pass++) {
    const src = cur
    cur = src.map((_, i) => {
      let x = 0
      let y = 0
      let s = 0
      for (let k = -R; k <= R; k++) {
        const q = src[Math.max(0, Math.min(src.length - 1, i + k))]
        const w = wt[k + R]
        x += q[0] * w
        y += q[1] * w
        s += w
      }
      return [x / s, y / s] as P2
    })
  }
  const len = [0]
  for (let i = 1; i < cur.length; i++) len.push(len[i - 1] + Math.hypot(cur[i][0] - cur[i - 1][0], cur[i][1] - cur[i - 1][1]))
  return { p: cur, l: len, L: len[len.length - 1] }
}

export const pointAt = (P: Polyline, d: number): P2 => {
  let lo = 1
  let hi = P.l.length - 1
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (P.l[m] < d) lo = m + 1
    else hi = m
  }
  const a = P.p[lo - 1]
  const b = P.p[lo]
  const u = cl((d - P.l[lo - 1]) / (P.l[lo] - P.l[lo - 1] || 1))
  return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)]
}

export const nearestArc = (P: Polyline, q: P2): number => {
  let bi = 0
  let bd = 1e9
  P.p.forEach((p, i) => {
    const d = Math.hypot(p[0] - q[0], p[1] - q[1])
    if (d < bd) {
      bd = d
      bi = i
    }
  })
  return P.l[bi]
}

/** Total time of the flight timeline (head launch at T0, end of line at T1). */
export const FLIGHT_T = 16
export const T0 = 1.55
export const T1 = 10.6
export const BASE: P2 = [513.5, 1392]
/** The bend the head flies into at the end; the zoom target. */
export const BEND_END: P2 = [514, 485]
export const ZOOM_TARGET = 3
export const HEAD_RATE = 240

export interface Flight {
  path: Polyline
  stars: P2[]
  /** Arc length the head ends at; arc length of the bend (comet length in world units = LT). */
  dEnd: number
  starT: number[]
  rot: number
  lt: number
  /** Arc length (units) the head has travelled at time t (monotone, ends at dEnd). */
  head(t: number): number
  camY(t: number): number
  track(t: number): P2
  headTable: Float64Array
}

let cached: Flight | null = null

export function buildFlight(): Flight {
  if (cached) return cached
  const path = smoothPath(CONTROL, 10)
  const hd = nearestArc(path, [872, 450])
  const dEnd = hd + 34
  const n = path.p.length
  const curv = new Float64Array(n)
  for (let i = 2; i < n - 2; i++) {
    const a = path.p[i - 2]
    const b = path.p[i]
    const c2 = path.p[i + 2]
    let d = Math.atan2(c2[1] - b[1], c2[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])
    d = Math.atan2(Math.sin(d), Math.cos(d))
    curv[i] = Math.abs(d) / 6
  }
  const sm = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    let s = 0
    let c = 0
    for (let j = -12; j <= 12; j++) {
      const q = i + j
      if (q >= 0 && q < n) {
        s += curv[q]
        c++
      }
    }
    sm[i] = s / c
  }
  const curvF = (s: number) => {
    let lo = 0
    let hi = path.l.length - 1
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (path.l[m] < s) lo = m + 1
      else hi = m
    }
    return Math.max(0.4, 1 / (1 + 38 * sm[lo]))
  }
  const T = FLIGHT_T
  const nn = Math.ceil(T * HEAD_RATE) + 1
  const raw = new Float64Array(nn)
  let s = 0
  let v = 0
  for (let i = 0; i < nn; i++) {
    const t = i / HEAD_RATE
    if (t > T0) {
      const p = seg(t, T0, T1)
      const g = (2.4 * Math.exp(-(t - T0) / 0.42) + 1.15 * Math.pow(1 - p, 1.35)) * oQuart(seg(t, T0, T0 + 0.16))
      v += (g * curvF((s * dEnd) / 3200) - v) * Math.min(1, 9 / HEAD_RATE)
      s += v / HEAD_RATE
    }
    raw[i] = s
  }
  const k = dEnd / raw[nn - 1]
  const headTable = raw.map((x) => x * k)
  const head = (t: number) => {
    const f = cl(t / T) * (headTable.length - 1)
    const i = Math.floor(f)
    const u = f - i
    return lerp(headTable[i], headTable[Math.min(i + 1, headTable.length - 1)], u)
  }
  const stars = STAR_POINTS
  const starT = stars.map((st) => {
    const sd = nearestArc(path, st)
    let t = T0
    while (t < T1 && head(t) < sd) t += 0.005
    return t
  })
  const ang = (d: number) => {
    const a = pointAt(path, d - 4)
    const b = pointAt(path, d + 4)
    return Math.atan2(b[1] - a[1], b[0] - a[0])
  }
  const rot = Math.atan2(144, 275) - ang(hd)
  // cameras: critically damped springs integrated ahead of time (dt = 1/240)
  const camTab: number[] = []
  {
    const dt = 1 / HEAD_RATE
    let y = 720
    let vy = 0
    let mn = 1e9
    const w = 9
    for (let t = 0; t <= T + dt; t += dt) {
      const d = head(t)
      if (t > T0) mn = Math.min(mn, pointAt(path, d)[1])
      const tg = Math.max(0, Math.min(720, mn - 340))
      vy += (w * w * (tg - y) - 2 * w * vy) * dt
      y += vy * dt
      camTab.push(y)
    }
  }
  const trkTab: P2[] = []
  {
    const dt = 1 / HEAD_RATE
    let p: P2 = [0, 0]
    const vv: P2 = [0, 0]
    const w = 4.2
    for (let t = 0; t <= T + dt; t += dt) {
      const q = pointAt(path, head(t))
      if (t < 6) {
        p = [q[0], q[1]]
        vv[0] = vv[1] = 0
      } else {
        for (const j of [0, 1] as const) {
          vv[j] += (w * w * (q[j] - p[j]) - 2 * w * vv[j]) * dt
          p[j] += vv[j] * dt
        }
      }
      trkTab.push([p[0], p[1]])
    }
  }
  const camY = (t: number) => camTab[Math.min(camTab.length - 1, Math.max(0, Math.round(t * HEAD_RATE)))]
  const track = (t: number) => trkTab[Math.min(trkTab.length - 1, Math.max(0, Math.round(t * HEAD_RATE)))]
  cached = { path, stars, dEnd, starT, rot, lt: 640 / ZOOM_TARGET, head, camY, track, headTable }
  return cached
}

/** Camera of the flight at time t: world centre, screen anchor, rotation, zoom, shake. Mirrors GlowLab's scene(). */
export interface FlightView {
  /** Rotation (rad), zoom, screen anchor (canvas px) and world centre the camera looks at. */
  rot: number
  zoom: number
  sx: number
  sy: number
  wx: number
  wy: number
  /** Zoom blend 0..1 (0 = panorama, 1 = into the bend). */
  zb: number
}

export function flightView(f: Flight, t: number, reduced = false): FlightView {
  const zb = ioCub(seg(t, 6.9, 9.4))
  const Z = Math.exp(Math.log(ZOOM_TARGET) * zb) * (1 + 0.1 * ioCub(seg(t, 9, 11.6)))
  const hp = f.track(t)
  const wcx = lerp(FLIGHT_W / 2, hp[0], zb)
  const wcy = lerp(FLIGHT_H / 2 + f.camY(t), hp[1], zb)
  const scx = lerp(FLIGHT_W / 2, BEND_END[0], zb)
  const scy = lerp(FLIGHT_H / 2, BEND_END[1], zb)
  // a soft handheld drift that fades in with the line and out again; reduced motion drops it (and the launch kick)
  const TAU = Math.PI * 2
  const kick = !reduced && t > T0 ? 16 * Math.exp(-(t - T0) * 4.5) * Math.sin((t - T0) * 13) : 0
  const fl = reduced ? 0 : ioCub(seg(t, 3.2, 5)) * (1 - ioCub(seg(t, 13.4, 15.4)))
  const T = FLIGHT_T
  const dx = fl * (5 * Math.sin((TAU * t) / T) + 2.5 * Math.sin((TAU * 2 * t) / T + 1))
  const dy = fl * 4 * Math.sin((TAU * t) / T + 2) + kick
  const dr = fl * 0.012 * Math.sin((TAU * t) / T + 0.5)
  return { rot: f.rot * zb + dr, zoom: Z, sx: scx + dx, sy: scy + dy, wx: wcx, wy: wcy, zb }
}

/** Flight canvas px -> our Figma frame (1440 x 900): the canvas is fitted to the frame height and centred. */
export const FLIGHT_K = 900 / FLIGHT_H
export function flightToFigma(x: number, y: number, v: FlightView, out: P2 = [0, 0]): P2 {
  const c = Math.cos(v.rot)
  const s = Math.sin(v.rot)
  const ux = (x - v.wx) * v.zoom
  const uy = (y - v.wy) * v.zoom
  const cx = v.sx + ux * c - uy * s
  const cy = v.sy + ux * s + uy * c
  out[0] = 720 + (cx - FLIGHT_W / 2) * FLIGHT_K
  out[1] = 450 + (cy - FLIGHT_H / 2) * FLIGHT_K
  return out
}
