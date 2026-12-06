import { makeScene } from '../makeScene'

/** Scene 6 · Withdrawal (Figma "Scene 1"). PLACEHOLDER: hold-to-breathe is stubbed as timers. */
export default makeScene({
  id: 6,
  timers: { idleToActing: 4, actingToConsequence: 8, consequenceToSettled: 3 },
  dim: (s) => (s === 'consequence' ? 0.35 : 0.55),
  items: (s) => {
    if (s === 'consequence') return [{ kind: 'aura', x: 720, y: 319, size: 260, opacity: 0.8 }, { kind: 'pet', x: 746, y: 316, size: 108.8, state: 'neutral' }]
    if (s === 'alt') return [{ kind: 'pet', x: 643, y: 375, size: 83.2, state: 'withdrawn' }]
    return [{ kind: 'aura', x: 720, y: 319, size: 260, opacity: s === 'acting' ? 0.6 : 0.3 }, { kind: 'pet', x: 720, y: 319, size: 102.4, state: 'withdrawn' }]
  },
})
