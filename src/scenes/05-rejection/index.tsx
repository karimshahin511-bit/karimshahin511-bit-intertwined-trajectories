import { makeScene } from '../makeScene'

/** Scene 5 · Rejection (Figma "Scene 0"). PLACEHOLDER: reach -> other drifts away -> rejected. */
export default makeScene({
  id: 5,
  timers: { idleToActing: 8, actingToConsequence: 1.2, consequenceToSettled: 2.5 },
  items: (s) => {
    if (s === 'acting') return [{ kind: 'pet', x: 648, y: 319, size: 192, state: 'curious' }, { kind: 'other', x: 979, y: 239, h: 210, state: 'turning-away', opacity: 0.75 }]
    if (s === 'consequence') return [{ kind: 'pet', x: 648, y: 350, size: 192, state: 'rejected' }, { kind: 'other', x: 1040, y: 230, h: 210, state: 'turning-away', opacity: 0 }]
    if (s === 'alt') return [{ kind: 'pet', x: 504, y: 359, size: 192, state: 'neutral' }, { kind: 'other', x: 1000, y: 250, h: 210, state: 'turning-away', opacity: 0.3 }]
    return [{ kind: 'pet', x: 504, y: 359, size: 192, state: 'neutral' }, { kind: 'other', x: 864, y: 313, h: 210, state: 'present' }]
  },
})
