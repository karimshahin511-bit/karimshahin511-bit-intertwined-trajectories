/**
 * Relational light per beat. The storyboard table (`Beat.light`) holds the targets a beat writes on entry; the state a
 * beat STARTS from is what the beats before it left behind. Both are pure data, so a replay from Graph World can snap
 * the live light to the start of any beat without touching the narrative state.
 */
import { RELATIONAL_DEFAULT, setRelational, snapRelational, type RelationalState } from '../engine/relational'
import { BEAT_ORDER, STORYBOARD, beatById, firstBeatOfScene, type BeatId } from './storyboard'

/** The Pet's own colour comes back in Withdrawal; the other's accent is violet-pink, the partner's amber. */
export const PARTNER_ACCENT = '#ffb559'

/** Beats that precede `id` on its own path (the NO and YES branches never see each other). */
function pathBefore(id: BeatId): BeatId[] {
  const i = BEAT_ORDER.indexOf(id)
  const branch = beatById(id).branch
  return BEAT_ORDER.slice(0, i).filter((b) => {
    const bb = beatById(b).branch
    return !bb || bb === branch
  })
}

/** The relational state at the start of a beat: the defaults folded through every earlier beat's targets. */
export function startState(id: BeatId): RelationalState {
  const s: RelationalState = { ...RELATIONAL_DEFAULT }
  for (const b of pathBefore(id)) Object.assign(s, beatById(b).light)
  if (beatById(id).branch === 'yes') s.accentColor = PARTNER_ACCENT
  return s
}

/** The state a beat settles on (its own targets applied on top of its start). */
export function endState(id: BeatId): RelationalState {
  return { ...startState(id), ...beatById(id).light }
}

/** Entering a beat: on a replay (or any scene entry) jump to where it starts, then write its targets. */
export function enterBeatLight(id: BeatId, opts: { snap: boolean; from?: RelationalState | null }): void {
  if (opts.snap) snapRelational(opts.from ?? startState(id))
  setRelational(beatById(id).light)
}

/**
 * Scene entry: snap to the start of the scene's first beat (the stored state of the journey wins over the table).
 * The black hole's absorption belongs to the scene that shows the black hole: no scene opens inside it (otherwise the
 * next scene would start in a black frame that takes seconds to clear).
 */
export function snapToScene(scene: number, stored?: RelationalState | null): void {
  snapRelational({ ...(stored ?? startState(firstBeatOfScene(scene))), absorb: 0 })
}

/** Graph World: whatever a scene's light did, the graph is not inside it (the black hole stays in its scene). */
export function settleForGraph(): void {
  snapRelational({ absorb: 0 })
}

export const ALL_BEATS = STORYBOARD.map((b) => b.id)
