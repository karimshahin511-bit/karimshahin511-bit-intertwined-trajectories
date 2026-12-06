import { makeScene } from '../makeScene'

/** Scene 8 · Shared moments (Figma "Scene 5"). PLACEHOLDER: call and response is stubbed as timers. */
export default makeScene({
  id: 8,
  timers: { idleToActing: 5, actingToConsequence: 4, consequenceToSettled: 2.5 },
  narrativeKeys: { acting: 'call', consequence: 'consequence', alt: 'echo' },
  items: (s) => {
    if (s === 'acting') return [{ kind: 'pet', x: 576, y: 365, size: 128, state: 'excited' }, { kind: 'partner', x: 806, y: 365, size: 128, state: 'pulse' }]
    if (s === 'consequence') return [{ kind: 'pet', x: 600, y: 330, size: 128, state: 'connected' }, { kind: 'partner', x: 780, y: 330, size: 128, state: 'default' }]
    return [{ kind: 'pet', x: 576, y: 365, size: 128, state: 'connected' }, { kind: 'partner', x: 806, y: 365, size: 128, state: 'default' }]
  },
})
