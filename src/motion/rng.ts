/** Small deterministic PRNG (mulberry32). Same seed => same sequence, everywhere. */
export interface Rng {
  /** Uniform [0, 1). */
  next(): number
  range(a: number, b: number): number
  chance(p: number): boolean
  /** Exponential-ish skew: mostly short, occasionally long, bounded to [0, 1]. */
  skewed(): number
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0 || 0x9e3779b9
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    chance: (p) => next() < p,
    skewed: () => Math.min(1, -Math.log(1 - next() * 0.9) / 2.3),
  }
}

/** Stable string -> 32-bit seed. */
export function hashSeed(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
