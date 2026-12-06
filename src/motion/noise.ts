/**
 * Seeded simplex noise (2D / 3D), curl noise and fbm. Smooth, band-limited and deterministic per seed;
 * used for idle drift so nothing is a bare sine loop.
 */
import { createRng } from './rng'

const G3 = 1 / 6
const F3 = 1 / 3
const F2 = 0.5 * (Math.sqrt(3) - 1)
const G2 = (3 - Math.sqrt(3)) / 6
const GRAD3 = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
]

export interface Noise {
  /** [-1, 1] */
  n2(x: number, y: number): number
  /** [-1, 1] */
  n3(x: number, y: number, z: number): number
  /** Fractal sum of n2, normalised to ~[-1, 1]. */
  fbm2(x: number, y: number, octaves?: number): number
  /** Divergence-free 2D vector field sampled at (x, y, t): smooth swirling wander without sinks. */
  curl2(x: number, y: number, t: number, out?: { x: number; y: number }): { x: number; y: number }
}

export function createNoise(seed = 1): Noise {
  const rng = createRng(seed)
  const p = new Uint8Array(256)
  for (let i = 0; i < 256; i++) p[i] = i
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1))
    const t = p[i]
    p[i] = p[j]
    p[j] = t
  }
  const perm = new Uint8Array(512)
  const pm12 = new Uint8Array(512)
  for (let i = 0; i < 512; i++) {
    perm[i] = p[i & 255]
    pm12[i] = perm[i] % 12
  }

  const n2 = (xin: number, yin: number): number => {
    const s = (xin + yin) * F2
    const i = Math.floor(xin + s)
    const j = Math.floor(yin + s)
    const t = (i + j) * G2
    const x0 = xin - (i - t)
    const y0 = yin - (j - t)
    const i1 = x0 > y0 ? 1 : 0
    const j1 = x0 > y0 ? 0 : 1
    const x1 = x0 - i1 + G2
    const y1 = y0 - j1 + G2
    const x2 = x0 - 1 + 2 * G2
    const y2 = y0 - 1 + 2 * G2
    const ii = i & 255
    const jj = j & 255
    let n = 0
    let tt = 0.5 - x0 * x0 - y0 * y0
    if (tt > 0) {
      const g = GRAD3[pm12[ii + perm[jj]]]
      tt *= tt
      n += tt * tt * (g[0] * x0 + g[1] * y0)
    }
    tt = 0.5 - x1 * x1 - y1 * y1
    if (tt > 0) {
      const g = GRAD3[pm12[ii + i1 + perm[jj + j1]]]
      tt *= tt
      n += tt * tt * (g[0] * x1 + g[1] * y1)
    }
    tt = 0.5 - x2 * x2 - y2 * y2
    if (tt > 0) {
      const g = GRAD3[pm12[ii + 1 + perm[jj + 1]]]
      tt *= tt
      n += tt * tt * (g[0] * x2 + g[1] * y2)
    }
    return 70 * n
  }

  const n3 = (xin: number, yin: number, zin: number): number => {
    const s = (xin + yin + zin) * F3
    const i = Math.floor(xin + s)
    const j = Math.floor(yin + s)
    const k = Math.floor(zin + s)
    const t = (i + j + k) * G3
    const x0 = xin - (i - t)
    const y0 = yin - (j - t)
    const z0 = zin - (k - t)
    let i1: number, j1: number, k1: number, i2: number, j2: number, k2: number
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0 }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1 }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1 }
    } else if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1 }
    else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1 }
    else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0 }
    const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3
    const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3
    const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3
    const ii = i & 255, jj = j & 255, kk = k & 255
    let n = 0
    const corner = (x: number, y: number, z: number, gi: number) => {
      let tt = 0.6 - x * x - y * y - z * z
      if (tt < 0) return 0
      const g = GRAD3[gi]
      tt *= tt
      return tt * tt * (g[0] * x + g[1] * y + g[2] * z)
    }
    n += corner(x0, y0, z0, pm12[ii + perm[jj + perm[kk]]])
    n += corner(x1, y1, z1, pm12[ii + i1 + perm[jj + j1 + perm[kk + k1]]])
    n += corner(x2, y2, z2, pm12[ii + i2 + perm[jj + j2 + perm[kk + k2]]])
    n += corner(x3, y3, z3, pm12[ii + 1 + perm[jj + 1 + perm[kk + 1]]])
    return 32 * n
  }

  const fbm2 = (x: number, y: number, octaves = 3): number => {
    let sum = 0
    let amp = 1
    let norm = 0
    let f = 1
    for (let o = 0; o < octaves; o++) {
      sum += amp * n2(x * f + o * 31.7, y * f - o * 17.3)
      norm += amp
      amp *= 0.5
      f *= 2
    }
    return sum / norm
  }

  const curl2 = (x: number, y: number, t: number, out = { x: 0, y: 0 }) => {
    const e = 0.05
    // potential psi(x, y) = n3(x, y, t); curl = (dpsi/dy, -dpsi/dx)
    const dy = (n3(x, y + e, t) - n3(x, y - e, t)) / (2 * e)
    const dx = (n3(x + e, y, t) - n3(x - e, y, t)) / (2 * e)
    out.x = dy
    out.y = -dx
    return out
  }

  return { n2, n3, fbm2, curl2 }
}
