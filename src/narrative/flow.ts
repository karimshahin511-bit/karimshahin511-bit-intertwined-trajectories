/**
 * The narrative flow as pure functions: what follows what, which graph nodes are locked / available / completed,
 * when the Reflection choice is pending. The store, the Graph World and the UI all read these, so they cannot disagree.
 */
export type Choice = 'yes' | 'no' | null
export type NodeState = 'locked' | 'available' | 'completed'

/** Scene ids of the partner branch (Real Meeting, Shared Moments, Ending). */
export const PARTNER_SCENES = [7, 8, 9]
/** The last scene of the first arc: after Withdrawal the story reflects in Graph World. */
export const LAST_ARC_SCENE = 6

export type After = number | 'graph' | 'reveal'

/**
 * What follows scene `id` when it is finished. Owner review (2026-12-08): after every scene the story returns to Graph
 * World, where the Pet's trajectory grows by the stretch just lived; the next node (or the Reflection after Withdrawal)
 * continues it. The last scene opens the reveal.
 */
export function afterScene(id: number): After {
  if (id >= 9) return 'reveal'
  return 'graph'
}

export function nodeState(scene: number, completed: number[], choice: Choice): NodeState {
  if (completed.includes(scene)) return 'completed'
  if (scene === 1) return 'available'
  if (PARTNER_SCENES.includes(scene)) {
    if (choice !== 'yes') return 'locked'
    return scene === 7 || completed.includes(scene - 1) ? 'available' : 'locked'
  }
  return completed.includes(scene - 1) ? 'available' : 'locked'
}

/** First scene that can be played next (null: nothing left to play, or the Reflection choice is pending). */
export function nextSceneId(completed: number[], choice: Choice): number | null {
  for (let i = 1; i <= 9; i++) if (nodeState(i, completed, choice) === 'available') return i
  return null
}

/** The choice "Open to a new connection?" is offered once Withdrawal is done and until it has been answered. */
export const reflectionPending = (completed: number[], choice: Choice): boolean => completed.includes(LAST_ARC_SCENE) && choice === null

/** Scenes that count as the arc the player has fully lived (for the graph's roadmap and the Reveal). */
export const arcComplete = (completed: number[]): boolean => [1, 2, 3, 4, 5, 6].every((s) => completed.includes(s))
