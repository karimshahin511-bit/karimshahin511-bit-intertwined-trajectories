import { create } from 'zustand'
import { SCENE_COUNT, GENESIS_STEPS } from '../data/journey'

export type Phase = 'landing' | 'genesis' | 'graph' | 'scene' | 'reveal'
export type StageVariant = 'start' | 'acting' | 'consequence' | 'alt'

export interface Settings {
  reducedMotion: boolean
  sound: boolean
  idleAdvance: boolean
  graphLabels: boolean
}

export interface NavSnapshot {
  phase: Phase
  sceneId: number | null
  genesisStep: number
}

export interface JourneyState extends NavSnapshot {
  /** Scene ids completed (settled) in this journey, in completion order, unique. */
  completed: number[]
  /** Per-scene stage variant; scenes write via setStage. */
  stage: Record<number, StageVariant>
  /** True once the current scene has signalled completion (settled). */
  settled: boolean
  /** Increments whenever a scene must remount (enter / Again). */
  epoch: number
  paused: boolean
  settingsOpen: boolean
  settings: Settings
  /** Back stack for reversible navigation. */
  history: NavSnapshot[]
  /** The Pet's chosen outline (contour points, rest-radius units, y up) or null for the original round Pet. */
  petShape: number[] | null
}

export interface JourneyActions {
  begin(): void
  setGenesisStep(i: number): void
  /** Persist (or clear with null) the Pet's customised outline; used by the Pet in every later scene and the graph heads. */
  setPetShape(shape: number[] | null): void
  advanceGenesis(): void
  skipIntro(): void
  enterGraph(): void
  enterScene(id: number): void
  setStage(id: number, v: StageVariant): void
  completeScene(id: number): void
  nextScene(): void
  againScene(): void
  backToGraph(): void
  enterReveal(): void
  /** Restart the journey from the graph intro (Again on the reveal). */
  restartJourney(): void
  exitToLanding(): void
  setPaused(p: boolean): void
  togglePause(): void
  setSettingsOpen(o: boolean): void
  setSetting<K extends keyof Settings>(k: K, v: Settings[K]): void
  /** Undo the last navigation (history pop). */
  back(): void
}

export type JourneyStore = JourneyState & JourneyActions

const HISTORY_LIMIT = 64
/** Minimum time a genesis step must have been on screen before an input / timer may advance it. */
export const stepLock = { ms: 450 }
let stepAt = 0
export const LAST_GENESIS = GENESIS_STEPS.length - 1
/** The journey opens on the cinematic GlowLab flight; the old wake / thread steps (0a-0c) stay reachable only by explicit jumps. */
export const GENESIS_START = GENESIS_STEPS.indexOf('0d')

export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export function initialState(): JourneyState {
  return {
    phase: 'landing',
    sceneId: null,
    genesisStep: 0,
    completed: [],
    stage: {},
    settled: false,
    epoch: 0,
    paused: false,
    settingsOpen: false,
    settings: {
      reducedMotion: prefersReducedMotion(),
      sound: false,
      idleAdvance: false,
      graphLabels: false,
    },
    history: [],
    petShape: null,
  }
}

const snap = (s: NavSnapshot): NavSnapshot => ({ phase: s.phase, sceneId: s.sceneId, genesisStep: s.genesisStep })
const pushed = (s: JourneyState): NavSnapshot[] => [...s.history, snap(s)].slice(-HISTORY_LIMIT)
const clampScene = (id: number) => Math.min(SCENE_COUNT, Math.max(1, Math.round(id)))

export const useJourney = create<JourneyStore>()((set, get) => ({
  ...initialState(),

  begin: () => (stepAt = typeof performance !== 'undefined' ? performance.now() : 0, set((s) => ({ phase: 'genesis', genesisStep: GENESIS_START, history: pushed(s), paused: false }))),
  setPetShape: (shape) => set({ petShape: shape && shape.length ? shape.slice() : null }),
  setGenesisStep: (i) => {
    stepAt = typeof performance !== 'undefined' ? performance.now() : 0
    set({ genesisStep: Math.min(LAST_GENESIS, Math.max(0, i)) })
  },
  advanceGenesis: () => {
    const s = get()
    if (s.phase !== 'genesis') return
    // one press can never carry through two steps: a step that has just begun ignores advances for a beat
    const now = typeof performance !== 'undefined' ? performance.now() : 0
    if (now - stepAt < stepLock.ms) return
    stepAt = now
    if (s.genesisStep >= LAST_GENESIS) get().enterGraph()
    else set({ genesisStep: s.genesisStep + 1 })
  },
  skipIntro: () => get().enterGraph(),
  enterGraph: () =>
    set((s) => ({
      phase: 'graph',
      sceneId: null,
      settled: false,
      paused: false,
      settingsOpen: false,
      history: s.phase === 'graph' ? s.history : pushed(s),
    })),
  enterScene: (id) =>
    set((s) => {
      const sceneId = clampScene(id)
      return {
        phase: 'scene',
        sceneId,
        settled: false,
        paused: false,
        settingsOpen: false,
        epoch: s.epoch + 1,
        stage: { ...s.stage, [sceneId]: 'start' },
        history: pushed(s),
      }
    }),
  setStage: (id, v) => set((s) => (s.stage[id] === v ? s : { stage: { ...s.stage, [id]: v } })),
  completeScene: (id) =>
    set((s) => ({
      settled: s.sceneId === id ? true : s.settled,
      completed: s.completed.includes(id) ? s.completed : [...s.completed, id],
    })),
  nextScene: () => {
    const s = get()
    if (s.phase !== 'scene' || s.sceneId == null) return
    const id = s.sceneId
    // Continue/N counts the scene as passed even if it was skipped.
    if (!s.completed.includes(id)) set({ completed: [...s.completed, id] })
    if (id >= SCENE_COUNT) get().enterReveal()
    else get().enterScene(id + 1)
  },
  againScene: () =>
    set((s) => {
      if (s.sceneId == null) return s
      return { settled: false, paused: false, settingsOpen: false, epoch: s.epoch + 1, stage: { ...s.stage, [s.sceneId]: 'start' } }
    }),
  backToGraph: () => get().enterGraph(),
  enterReveal: () => set((s) => ({ phase: 'reveal', sceneId: null, paused: false, settingsOpen: false, history: pushed(s) })),
  restartJourney: () =>
    set((s) => ({
      phase: 'graph',
      sceneId: null,
      completed: [],
      stage: {},
      settled: false,
      paused: false,
      settingsOpen: false,
      epoch: s.epoch + 1,
      history: pushed(s),
    })),
  // the shape is the player's own: it survives leaving to the landing page
  exitToLanding: () => set((s) => ({ ...initialState(), settings: s.settings, petShape: s.petShape, epoch: s.epoch + 1 })),
  setPaused: (p) => set((s) => (s.phase === 'scene' || s.phase === 'graph' || s.phase === 'reveal' ? { paused: p, settingsOpen: p ? s.settingsOpen : false } : s)),
  togglePause: () => get().setPaused(!get().paused),
  setSettingsOpen: (o) => set((s) => ({ settingsOpen: o, paused: o ? true : s.paused && s.phase === 'scene' })),
  setSetting: (k, v) => set((s) => ({ settings: { ...s.settings, [k]: v } })),
  back: () =>
    set((s) => {
      const prev = s.history[s.history.length - 1]
      if (!prev) return s
      return { ...prev, history: s.history.slice(0, -1), paused: false, settingsOpen: false, settled: false, epoch: s.epoch + 1 }
    }),
}))

/** Plain snapshot (serialisable) for debug / tests. */
export function snapshot(s: JourneyStore) {
  return {
    phase: s.phase,
    sceneId: s.sceneId,
    genesisStep: GENESIS_STEPS[s.genesisStep],
    completed: [...s.completed],
    stage: { ...s.stage },
    settled: s.settled,
    paused: s.paused,
    settingsOpen: s.settingsOpen,
    settings: { ...s.settings },
    historyDepth: s.history.length,
    petShape: s.petShape ? s.petShape.length / 2 : 0,
    epoch: s.epoch,
  }
}

/** Highest-reached graph node index the "head" sits on (next scene to play). */
export function graphHeadIndex(completed: number[]): number {
  return Math.min(SCENE_COUNT - 1, completed.length)
}
