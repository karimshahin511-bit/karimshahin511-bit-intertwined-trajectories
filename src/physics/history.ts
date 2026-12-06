/** Fixed-capacity ring buffer of timestamped frames (oldest overwritten first). Pure data, no React. */
export interface Frame<T> {
  /** Seconds on the recorded timeline. */
  t: number
  v: T
}

export class HistoryBuffer<T> {
  private items: Array<Frame<T> | undefined>
  private head = 0
  private count = 0
  readonly capacity: number
  constructor(capacity: number) {
    this.capacity = capacity
    this.items = new Array(Math.max(2, capacity))
  }

  get length(): number {
    return this.count
  }

  clear(): void {
    this.items.fill(undefined)
    this.head = 0
    this.count = 0
  }

  /** i = 0 is the oldest frame. */
  at(i: number): Frame<T> | undefined {
    if (i < 0 || i >= this.count) return undefined
    return this.items[(this.head + i) % this.items.length]
  }

  get oldest(): Frame<T> | undefined {
    return this.at(0)
  }

  get latest(): Frame<T> | undefined {
    return this.at(this.count - 1)
  }

  /** Seconds of history currently held. */
  get span(): number {
    const a = this.oldest
    const b = this.latest
    return a && b ? b.t - a.t : 0
  }

  push(t: number, v: T): void {
    const cap = this.items.length
    if (this.count < cap) {
      this.items[(this.head + this.count) % cap] = { t, v }
      this.count++
    } else {
      this.items[this.head] = { t, v }
      this.head = (this.head + 1) % cap
    }
  }

  /** Index of the last frame with frame.t <= t (-1 if t precedes everything). */
  indexAtOrBefore(t: number): number {
    let lo = 0
    let hi = this.count - 1
    let ans = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (this.at(mid)!.t <= t) {
        ans = mid
        lo = mid + 1
      } else hi = mid - 1
    }
    return ans
  }

  /** The frames bracketing `t` and the blend factor between them (a === b at the ends). */
  sample(t: number): { a: Frame<T>; b: Frame<T>; k: number; index: number } | null {
    if (this.count === 0) return null
    const i = this.indexAtOrBefore(t)
    if (i < 0) {
      const f = this.at(0)!
      return { a: f, b: f, k: 0, index: 0 }
    }
    const a = this.at(i)!
    const b = this.at(Math.min(this.count - 1, i + 1))!
    const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0
    return { a, b, k, index: i }
  }

  /** Drop every frame newer than `t` (the future that was rewound away). */
  truncateAfter(t: number): void {
    while (this.count > 0 && this.at(this.count - 1)!.t > t) {
      this.items[(this.head + this.count - 1) % this.items.length] = undefined
      this.count--
    }
  }
}
