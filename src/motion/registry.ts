/**
 * Who is on stage right now: a tiny module-level registry the characters write to every frame (positions in
 * Figma px, breath phase, mood). Characters read it to look at each other, sync breath and notice one another;
 * auras read it to breathe with their owner. No React state, no allocation per frame.
 */
export type CharacterKind = 'pet' | 'partner' | 'other'

export interface StageEntry {
  id: number
  kind: CharacterKind
  /** Home position (Figma px), without autonomous offsets. */
  x: number
  y: number
  /** Rendered position (home + offsets). */
  rx: number
  ry: number
  size: number
  /** 0..1 eased inhale amount. */
  breath: number
  /** 0..1 position within the breath cycle (inhale first). */
  phase: number
  /** Glow-pulse and eye-sway phases (cycles) for Kuramoto coupling between bodies. */
  pulse: number
  eye: number
  stateKey: string
  /** 0..1 how alive/visible (opacity); hidden characters are ignored by others. */
  presence: number
}

const entries = new Map<number, StageEntry>()
let nextId = 1

export const registerCharacter = (kind: CharacterKind): StageEntry => {
  const e: StageEntry = { id: nextId++, kind, x: 720, y: 450, rx: 720, ry: 450, size: 128, breath: 0, phase: 0, pulse: 0, eye: 0, stateKey: '', presence: 0 }
  entries.set(e.id, e)
  return e
}
export const unregisterCharacter = (e: StageEntry): void => {
  entries.delete(e.id)
}
export const stageEntries = (): IterableIterator<StageEntry> => entries.values()
export const resetRegistry = (): void => {
  entries.clear()
}

/** Nearest visible other character of the wanted kinds. */
export function nearestOther(self: StageEntry, kinds: readonly CharacterKind[]): StageEntry | null {
  let best: StageEntry | null = null
  let bd = Infinity
  for (const e of entries.values()) {
    if (e === self || e.presence < 0.3 || !kinds.includes(e.kind)) continue
    const d = Math.hypot(e.x - self.x, e.y - self.y)
    if (d < bd) {
      bd = d
      best = e
    }
  }
  return best
}

/** Breath amount of the character an aura at (x, y) belongs to, or null if none is close enough. */
export function breathNear(x: number, y: number, maxDist = 150): number | null {
  let best: number | null = null
  let bd = maxDist
  for (const e of entries.values()) {
    if (e.presence < 0.2) continue
    const d = Math.hypot(e.rx - x, e.ry - y)
    if (d < bd) {
      bd = d
      best = e.breath
    }
  }
  return best
}

/** The visible Pet and the nearest visible other light (rendered Figma px), for the camera framing. */
export function petPair(): { pet: { x: number; y: number } | null; other: { x: number; y: number } | null } {
  let pet: StageEntry | null = null
  for (const e of entries.values()) if (e.kind === 'pet' && e.presence >= 0.3) pet = e
  if (!pet) return { pet: null, other: null }
  let best: StageEntry | null = null
  let bd = Infinity
  for (const e of entries.values()) {
    if (e === pet || e.kind === 'pet' || e.presence < 0.3) continue
    const d = Math.hypot(e.rx - pet.rx, e.ry - pet.ry)
    if (d < bd) {
      bd = d
      best = e
    }
  }
  return { pet: { x: pet.rx, y: pet.ry }, other: best ? { x: best.rx, y: best.ry } : null }
}

/** Distance (Figma px, rendered positions) from the visible Pet to the nearest visible Partner or Other; Infinity if none. */
export function petToOtherDistance(): number {
  let pet: StageEntry | null = null
  for (const e of entries.values()) if (e.kind === 'pet' && e.presence >= 0.3) pet = e
  if (!pet) return Infinity
  let bd = Infinity
  for (const e of entries.values()) {
    if (e === pet || e.kind === 'pet' || e.presence < 0.3) continue
    bd = Math.min(bd, Math.hypot(e.rx - pet.rx, e.ry - pet.ry))
  }
  return bd
}
