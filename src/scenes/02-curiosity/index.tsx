import { makeScene } from '../makeScene'

/** Scene 2 · Curiosity (Figma "Scene 3"). PLACEHOLDER: rest -> near -> met. */
export default makeScene({
  id: 2,
  timers: { idleToActing: 4, actingToConsequence: 2.5, consequenceToSettled: 3 },
  narrativeKeys: { acting: 'near', consequence: 'met', alt: 'back' },
  items: (s) => {
    const other = (x: number) => ({ kind: 'other' as const, x, y: 185, h: 230, variant: 'other-rejects-pet' as const, state: 'present' as const })
    if (s === 'acting') return [{ kind: 'pet', x: 640, y: 330, size: 270, state: 'curious' }, other(1040)]
    if (s === 'consequence') return [{ kind: 'pet', x: 790, y: 300, size: 270, state: 'connected' }, other(1000),
      { kind: 'sprite', url: '/assets/components/aura-breath-in-default.svg', x: 895, y: 270, w: 420, h: 220, opacity: 0.35 }]
    if (s === 'alt') return [{ kind: 'pet', x: 360, y: 350, size: 270, state: 'uncertain' }, other(1100)]
    return [{ kind: 'pet', x: 505, y: 330, size: 270, state: 'neutral' }, other(1080)]
  },
})
