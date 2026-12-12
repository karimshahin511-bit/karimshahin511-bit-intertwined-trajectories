/**
 * CONTRACT (shared by every subsystem): the persistent relational state of the story.
 *
 * One continuous, bounded state drives the character material, aura, environmental light, transitions and motion
 * parameters. Narrative code writes TARGETS only (`setRelational`); `stepRelational(dt)` eases the live values toward them
 * once per frame (called by the engine host). Renderers and motion read `relational` / `heartbeat` and never write.
 *
 * Honesty notes: `shared` and `accent` are stored emissive states (artistic), `phase` is a behavioural phase (not an
 * electromagnetic one), the heartbeat is a narrative device.
 */

export interface RelationalState {
  /** 0..1 the Pet's own luminous field (its identity). Fades in Darkness, restored in Withdrawal / Recovery. */
  individual: number
  /** 0..1 light shared between the Pet and the other entity (grows Curiosity -> Connection, absorbed by the black hole). */
  shared: number
  /** 0..1 strength of the other entity's colour accent around the Pet's original aura (persists from Curiosity to Rejection). */
  accent: number
  /** The other entity's accent colour (linear-space mixing happens in the shaders). */
  accentColor: string
  /** The Pet's own colour, restored on recovery (never the shared colour). */
  ownColor: string
  /** 0..1 emotional intensity: drives heartbeat rate / amplitude, surface deformation, light modulation. */
  intensity: number
  /** 0..1 coordination between the two entities' behavioural phases (1 = in phase, 0 = independent). */
  coherence: number
  /** 0..1 how far the black hole has emerged / absorbs the shared light. */
  absorb: number
  /** 0..1 how present the other entity is (0 = gone). */
  otherPresence: number
}

export const RELATIONAL_DEFAULT: RelationalState = {
  individual: 1,
  shared: 0,
  accent: 0,
  accentColor: '#c79bff',
  ownColor: '#bdcccc',
  intensity: 0.2,
  coherence: 0,
  absorb: 0,
  otherPresence: 0,
}

type NumKey = { [K in keyof RelationalState]: RelationalState[K] extends number ? K : never }[keyof RelationalState]
const NUM_KEYS: NumKey[] = ['individual', 'shared', 'accent', 'intensity', 'coherence', 'absorb', 'otherPresence']

/** Live values (read-only for consumers). */
export const relational: RelationalState = { ...RELATIONAL_DEFAULT }
/** Targets written by the narrative. */
const target: RelationalState = { ...RELATIONAL_DEFAULT }
/** Per-key easing rate (1/s); narrative may override per write. */
const rate: Record<NumKey, number> = { individual: 0.8, shared: 0.6, accent: 0.5, intensity: 1.5, coherence: 1.0, absorb: 0.5, otherPresence: 0.9 }

export function setRelational(next: Partial<RelationalState>, rates?: Partial<Record<NumKey, number>>): void {
  Object.assign(target, next)
  if (next.accentColor) relational.accentColor = next.accentColor
  if (next.ownColor) relational.ownColor = next.ownColor
  if (rates) Object.assign(rate, rates)
}
export function relationalTarget(): Readonly<RelationalState> {
  return target
}
/** Jump live and target to a state (scene entry from Graph World / replay / rewind). */
export function snapRelational(s: Partial<RelationalState>): void {
  Object.assign(target, s)
  Object.assign(relational, s)
}
export function resetRelational(): void {
  snapRelational({ ...RELATIONAL_DEFAULT })
}

/* ------------------------------------------------------------------ heartbeat */

/**
 * The Pet's heartbeat: the ONLY source of camera zoom pulsation. Continuous and bounded.
 * rate 50..120 bpm and amplitude 0..1 follow `relational.intensity`; `pulse` is a lub-dub envelope in 0..1.
 * Consumers: camera (scale = 1 + pulse * CAMERA_PULSE * amp), character deformation, light modulation, audio hook.
 */
export interface Heartbeat {
  bpm: number
  amp: number
  /** Beat phase 0..1. */
  phase: number
  /** Current envelope 0..1 (lub at phase 0, dub at ~0.18). */
  pulse: number
  /** Increments each beat (audio hooks listen to changes). */
  beats: number
}
export const heartbeat: Heartbeat = { bpm: 60, amp: 0.15, phase: 0, pulse: 0, beats: 0 }
/** Maximum camera zoom displacement from one beat (fraction of scale). Reduced motion sets it to 0. */
export const CAMERA_PULSE = { max: 0.022 }

/**
 * Group review (2026-12-12): the scenes were too passive; where the Pet is anxious you feel its heart. Scenes set
 * `anxiety.target` (0..1); the heart beats faster and harder, every beat pushes the camera in (up to ANXIETY_PULSE on top
 * of CAMERA_PULSE) and the camera leans in (up to ANXIETY_LEAN). Reset between scenes; reduced motion keeps it still.
 */
export const anxiety = { target: 0, value: 0 }
export const ANXIETY_PULSE = 0.055
export const ANXIETY_LEAN = 0.07
export function setAnxiety(v: number): void {
  anxiety.target = Math.min(1, Math.max(0, v))
}
/**
 * Group review (2026-12-12, second round): in EVERY scene, the closer the Pet comes to another light (the Other or the
 * Partner), the faster its heart beats and the more the camera breathes in and out with it, so the heart rate is seen.
 * The engine host measures the distance each frame (`setNearness`); 0 = far apart, 1 = touching.
 */
export const nearness = { target: 0, value: 0 }
export const NEAR_PULSE = 0.045
/** Pet-to-other distance (Figma px) at which the heart starts to quicken, and at which it races. */
export const NEAR_FAR = 780
export const NEAR_CLOSE = 300
export function nearnessFromDistance(d: number): number {
  const x = Math.min(1, Math.max(0, (NEAR_FAR - d) / (NEAR_FAR - NEAR_CLOSE)))
  return x * x * (3 - 2 * x)
}
export function setNearness(v: number): void {
  nearness.target = Math.min(1, Math.max(0, v))
}
/** Camera zoom factor for the current heartbeat (1 = rest). */
export function cameraBeat(reduced: boolean): number {
  if (reduced) return 1
  const a = anxiety.value
  const n = nearness.value
  return (1 + ANXIETY_LEAN * a) * (1 + heartbeat.pulse * (CAMERA_PULSE.max + ANXIETY_PULSE * a + NEAR_PULSE * n))
}

type BeatListener = (beat: number, strength: number) => void
const beatListeners = new Set<BeatListener>()
/** Sound / haptics hook: called on every beat with its strength (0..1). */
export function onHeartbeat(fn: BeatListener): () => void {
  beatListeners.add(fn)
  return () => beatListeners.delete(fn)
}

const env = (p: number) => {
  const lub = Math.exp(-((p - 0.02) ** 2) / 0.0012)
  const dub = 0.6 * Math.exp(-((p - 0.2) ** 2) / 0.0016)
  return Math.min(1, lub + dub)
}

/** Ease live values toward targets and advance the heartbeat. Call once per frame with real dt (s). */
export function stepRelational(dt: number): void {
  const h = Math.min(Math.max(dt, 0), 0.1)
  for (const k of NUM_KEYS) {
    const a = 1 - Math.exp(-rate[k] * h)
    relational[k] += ((target[k] as number) - relational[k]) * a
  }
  anxiety.value += (anxiety.target - anxiety.value) * (1 - Math.exp(-1.5 * h))
  nearness.value += (nearness.target - nearness.value) * (1 - Math.exp(-2 * h))
  const I = Math.min(1, Math.max(0, Math.max(relational.intensity, anxiety.value, 0.9 * nearness.value)))
  const bpmT = 50 + 70 * I
  heartbeat.bpm += (bpmT - heartbeat.bpm) * (1 - Math.exp(-0.8 * h))
  const ampT = 0.25 + 0.75 * I * I
  heartbeat.amp += (ampT - heartbeat.amp) * (1 - Math.exp(-1.2 * h))
  heartbeat.phase += (heartbeat.bpm / 60) * h
  if (heartbeat.phase >= 1) {
    heartbeat.phase -= 1
    heartbeat.beats++
    for (const fn of beatListeners) fn(heartbeat.beats, heartbeat.amp)
  }
  heartbeat.pulse = env(heartbeat.phase) * heartbeat.amp
}
