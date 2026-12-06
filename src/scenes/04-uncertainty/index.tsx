import { makeScene } from '../makeScene'

/** Scene 4 · Uncertainty (Figma "Scene 6"). PLACEHOLDER: quiet -> tangle -> breathe/clear. */
export default makeScene({
  id: 4,
  timers: { idleToActing: 8, actingToConsequence: 6, consequenceToSettled: 3.5 },
  narrativeKeys: { acting: 'tangle-2', consequence: 'clear', alt: 'away' },
  items: (s) => {
    const other = { kind: 'other' as const, x: 1230, y: 520, h: 150, variant: 'other-rejects-pet' as const, state: 'present' as const }
    if (s === 'acting') return [{ kind: 'sprite', url: '/assets/components/ring-coil-flinch.svg', x: 720, y: 400, w: 400, h: 300, opacity: 0.9 }, { kind: 'pet', x: 720, y: 400, size: 270, state: 'agitated' }, other]
    if (s === 'consequence') return [{ kind: 'sprite', url: '/assets/components/ring-coil-calm.svg', x: 720, y: 400, w: 470, h: 330, opacity: 0.5 }, { kind: 'pet', x: 720, y: 400, size: 270, state: 'neutral' }, { ...other, x: 1000, y: 470 }]
    return [{ kind: 'sprite', url: '/assets/components/ring-coil-calm.svg', x: 720, y: 400, w: 440, h: 310, opacity: 0.8 }, { kind: 'pet', x: 720, y: 400, size: 270, state: 'uncertain' }, other]
  },
})
