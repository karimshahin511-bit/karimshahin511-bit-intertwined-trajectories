/**
 * Sound director: decides what plays from where the player is in the story.
 *
 * Beds (looped, crossfaded) follow the journey phase, the genesis step and the beat being lived:
 *  - 'base': the group's base loop under everything after Begin;
 *  - 'scene': the bed of the phase / beat (city on the landing, crowd, void, vinyl, tension, party, empty room...);
 *  - 'extra', 'extra2': layers some beats add (the overwhelming noise of overthinking, the heartbeat in the dark...).
 * Cues come from the narrative events every scene already emits (beat-enter, tap, hold, choice), from genesis step
 * changes and from the interface (hover, press, a line of text appearing, typing the Pet's name). Scenes add their own
 * few cues and gesture loops through `sound` directly.
 *
 * Pure mapping functions are exported for tests.
 */
import { GENESIS_STEPS, type GenesisStepId } from '../data/journey'
import { onNarrative } from '../narrative/events'
import type { BeatId } from '../narrative/storyboard'
import { useJourney, type JourneyStore } from '../state/store'
import { sound } from './engine'
import { anxiety, onHeartbeat } from '../engine/relational'

export interface Beds {
  base: string | null
  scene: string | null
  extra: string | null
  extra2: string | null
}

const SCENE_BED: Partial<Record<BeatId, Partial<Beds>>> = {
  curiosity: { scene: 'vinyl' },
  following: { scene: 'turns-warm' },
  connection: { scene: 'turns-warm' },
  blackhole: { scene: null, extra: 'heartbeat' },
  overthinking: { scene: 'tension', extra: 'overwhelm', extra2: 'scribbling' },
  convergence: { scene: null, extra: 'clock-fast' },
  rejection: { scene: null },
  jealousy: { scene: 'party' },
  darkness: { scene: 'empty-room', extra: 'heartbeat', extra2: 'bulb' },
  withdrawal: { scene: 'sad-song', extra: 'empty-room' },
  // the first real meeting: the nerve it takes, not a restaurant (owner review 2026-12-13: emotional sound only)
  'partner-meeting': { scene: 'courage' },
  'partner-moments': { scene: 'vinyl', extra: 'clock' },
  'ending-positive': { scene: 'water' },
}

type DirectorState = Pick<JourneyStore, 'phase' | 'genesisStep' | 'completed' | 'choice'>

/** The beds for a moment of the journey. `beat` is the beat currently lived inside a scene (null outside scenes). */
export function bedsFor(s: DirectorState, beat: BeatId | null): Beds {
  const none: Beds = { base: 'base', scene: null, extra: null, extra2: null }
  if (s.phase === 'landing') return { ...none, base: null, scene: 'city' }
  if (s.phase === 'genesis') {
    const id = GENESIS_STEPS[s.genesisStep] as GenesisStepId
    if (id === 'crowd') return { ...none, scene: 'crowd' }
    if (id === 'zoom' || id === '0e' || id === '0f' || id === '0g' || id === '0h') return { ...none, scene: 'void' }
    return none
  }
  if (s.phase === 'graph') {
    // the Reflection question waits after Withdrawal: courage, and a clock ticking while it waits
    if (s.completed.includes(6) && s.choice == null) return { ...none, scene: 'courage', extra: 'waiting-clock' }
    return { ...none, scene: 'void' }
  }
  if (s.phase === 'reveal') return { ...none, scene: 'water' }
  if (s.phase === 'scene' && beat) return { ...none, ...SCENE_BED[beat] }
  return none
}

/** Cue to play when a genesis step is entered. */
export const GENESIS_CUE: Partial<Record<GenesisStepId, string>> = {
  '0b': 'shimmer',
  '0c': 'moon-expanding',
  '0d': 'light-travelling',
  shape: 'planet-rising',
  '0e': 'whoosh',
  '0h': 'lights-on',
}

/** Cues for the beats entered (one-shots on top of the beds). */
export const BEAT_CUE: Partial<Record<BeatId, string>> = {
  curiosity: 'noticing', // the first time the Pet sees the other light
  following: 'heartbeat-boom',
  blackhole: 'time-stop', // the shared motion falls out of step
  rejection: 'stepping-back',
  jealousy: 'someone-else',
  'ending-peaceful': 'always-glowing',
}

/** Mount once (App): returns the cleanup. */
export function startSoundDirector(): () => void {
  const isTest = typeof location !== 'undefined' && new URLSearchParams(location.search).has('test')
  let beat: BeatId | null = null
  let beds: ReturnType<typeof bedsFor> | null = null
  const apply = () => {
    const s = useJourney.getState()
    const b = bedsFor(s, s.phase === 'scene' ? beat : null)
    beds = b
    sound.layer('base', b.base)
    sound.layer('scene', b.scene)
    sound.layer('extra', b.extra)
    sound.layer('extra2', b.extra2)
    sound.setDuck(s.paused || s.settingsOpen || s.page ? 0.35 : 1)
  }

  // the Sound setting (on by default; the ?test harness starts silent unless a test turns it on)
  if (isTest && !new URLSearchParams(location.search).has('sound')) useJourney.getState().setSetting('sound', false)
  sound.setEnabled(useJourney.getState().settings.sound)

  let prev = useJourney.getState()
  const unsubStore = useJourney.subscribe((s) => {
    if (s.settings.sound !== prev.settings.sound) sound.setEnabled(s.settings.sound)
    if (prev.phase === 'landing' && s.phase === 'genesis') sound.cue('to-the-stars')
    if (s.phase === 'genesis' && s.genesisStep !== prev.genesisStep) {
      const id = GENESIS_STEPS[s.genesisStep] as GenesisStepId
      const was = GENESIS_STEPS[prev.genesisStep] as GenesisStepId
      if (was === 'shape' && id !== 'shape') sound.cue('name-confirm')
      const c = GENESIS_CUE[id]
      if (c) sound.cue(c)
      zoomed = false
    }
    // a gesture loop (shaping, the Connection weave) never outlives its moment
    if (s.phase !== prev.phase || s.sceneId !== prev.sceneId || s.genesisStep !== prev.genesisStep) sound.layer('gesture', null)
    if (s.phase === 'reveal' && prev.phase !== 'reveal' && s.choice === 'yes') sound.cue('always-glowing')
    if (s.phase !== 'scene') beat = null
    prev = s
    apply()
  })

  const unsubNarr = onNarrative((e) => {
    if (e.type === 'beat-enter') {
      beat = e.beat
      const c = BEAT_CUE[e.beat]
      if (c) sound.cue(c)
      apply()
    } else if (e.type === 'tap' && e.target === 'disturbance') sound.cue('notification', { gap: 0.25 })
    else if (e.type === 'hold-start' && e.target === 'crowd') sound.cue('time-stop', { gap: 2 })
    else if (e.type === 'hold-complete' && e.target === 'crowd') sound.cue('noticing')
    else if (e.type === 'hold-complete' && e.target === 'connection') sound.cue('puzzle-click')
    else if (e.type === 'hold-start' && e.target === 'withdrawal-pet') sound.cue('breathing', { gap: 8 })
    else if (e.type === 'hold-complete' && e.target === 'withdrawal-pet') sound.cue('lights-on')
    else if (e.type === 'choice') {
      sound.cue('message-sent')
      if (e.value === 'yes') window.setTimeout(() => sound.cue('its-a-yes'), 650)
    }
  })

  // ---- interface and gestures (DOM)
  let zoomed = false
  const unlock = () => sound.unlock()
  const onDown = (e: PointerEvent) => {
    unlock()
    const s = useJourney.getState()
    if (s.phase === 'genesis' && GENESIS_STEPS[s.genesisStep] === 'shape' && !(e.target as HTMLElement).closest?.('button, input')) sound.layer('gesture', 'shaping')
  }
  const onUp = () => sound.layer('gesture', null)
  const onKey = (e: KeyboardEvent) => {
    unlock()
    const t = e.target as HTMLElement
    if (t?.classList?.contains('pet-identity__name') && e.key.length === 1) sound.cue('key-tap', { gap: 0.04, rate: 0.94 + Math.random() * 0.12 })
    if (e.key === '-' || e.key === '_') zoomCue()
  }
  const zoomCue = () => {
    const s = useJourney.getState()
    if (zoomed || s.phase !== 'genesis' || GENESIS_STEPS[s.genesisStep] !== 'zoom') return
    zoomed = true
    sound.cue('scroll-out')
  }
  const onWheel = () => zoomCue()
  const onTouchMove = () => zoomCue()
  const hoverable = 'button, [role="switch"], [role="radio"], .node-hit, a'
  let lastHover: Element | null = null
  const onOver = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return
    const el = (e.target as HTMLElement)?.closest?.(hoverable)
    if (el && el !== lastHover && !(el as HTMLButtonElement).disabled) sound.cue('ui-hover', { gap: 0.12 })
    lastHover = el ?? null
  }
  const onClick = (e: MouseEvent) => {
    const el = (e.target as HTMLElement)?.closest?.('button, .node-hit')
    if (!el || (el as HTMLButtonElement).disabled) return
    const id = el.getAttribute('data-testid') ?? ''
    if (id === 'begin' || id.startsWith('choice-')) return // these have their own cues
    sound.cue('ui-confirm', { gap: 0.2 })
  }
  // a narrative line appearing
  let lastLine = ''
  const mo = typeof MutationObserver !== 'undefined'
    ? new MutationObserver(() => {
        const t = document.querySelector('[data-testid="narrative"]')?.textContent?.trim() ?? ''
        if (t && t !== lastLine) sound.cue('ui-text', { gap: 1.5 })
        lastLine = t
      })
    : null
  mo?.observe(document.body, { subtree: true, childList: true, characterData: true })

  window.addEventListener('pointerdown', onDown, true)
  window.addEventListener('pointerup', onUp, true)
  window.addEventListener('pointercancel', onUp, true)
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('wheel', onWheel, { capture: true, passive: true })
  window.addEventListener('touchmove', onTouchMove, { capture: true, passive: true })
  window.addEventListener('pointerover', onOver, true)
  window.addEventListener('click', onClick, true)
  apply()

  if (isTest) (window as unknown as { __IT_SOUND?: unknown }).__IT_SOUND = { engine: sound, beds: () => sound.state }

  // the anxious Pet's heart, heard on every beat (in step with the camera pulse), unless a heartbeat bed already plays
  const unsubBeat = onHeartbeat(() => {
    const a = anxiety.value
    if (a < 0.35 || useJourney.getState().paused) return
    if (beds && Object.values(beds).includes('heartbeat')) return
    sound.cue('heartbeat', { gain: 0.35 + 0.65 * a, gap: 0.3 })
  })

  return () => {
    unsubStore()
    unsubNarr()
    unsubBeat()
    mo?.disconnect()
    window.removeEventListener('pointerdown', onDown, true)
    window.removeEventListener('pointerup', onUp, true)
    window.removeEventListener('pointercancel', onUp, true)
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('wheel', onWheel, true)
    window.removeEventListener('touchmove', onTouchMove, true)
    window.removeEventListener('pointerover', onOver, true)
    window.removeEventListener('click', onClick, true)
  }
}
