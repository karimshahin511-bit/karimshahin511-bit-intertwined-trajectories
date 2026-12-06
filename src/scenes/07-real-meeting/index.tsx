import { makeScene } from '../makeScene'

/** Scene 7 · Real meeting (Figma "Scene 7"). PLACEHOLDER: approach -> meet -> hold. */
export default makeScene({
  id: 7,
  timers: { idleToActing: 6, actingToConsequence: 7, consequenceToSettled: 2 },
  narrativeKeys: { acting: 'acting', consequence: 'consequence', alt: 'alt' },
  items: (s) => {
    if (s === 'acting') return [{ kind: 'pet', x: 440, y: 426, size: 192, state: 'curious' }, { kind: 'partner', x: 1080, y: 267, size: 192, state: 'default' }]
    if (s === 'consequence') return [{ kind: 'pet', x: 616, y: 351, size: 192, state: 'connected' }, { kind: 'partner', x: 824, y: 323, size: 192, state: 'pulse' }]
    if (s === 'alt') return [{ kind: 'pet', x: 300, y: 420, size: 192, state: 'uncertain' }, { kind: 'partner', x: 1296, y: 206, size: 192, state: 'pulse' }]
    return [{ kind: 'pet', x: 300, y: 420, size: 192, state: 'uncertain' }, { kind: 'partner', x: 1296, y: 206, size: 192, state: 'default' }]
  },
})
