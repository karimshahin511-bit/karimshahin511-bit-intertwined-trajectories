import { makeScene } from '../makeScene'

/** Scene 3 · Connection (Figma "Scene 4"). PLACEHOLDER: apart -> touch -> held -> woven. */
export default makeScene({
  id: 3,
  timers: { idleToActing: 6, actingToConsequence: 5, consequenceToSettled: 4 },
  narrativeKeys: { acting: 'touch', consequence: 'woven', alt: 'loose' },
  items: (s) => {
    const ring = (op: number, url = '/assets/components/ring-loop-calm.svg') => ({ kind: 'sprite' as const, url, x: 760, y: 410, w: 384, h: 204, opacity: op })
    if (s === 'acting') return [ring(0.9), { kind: 'pet', x: 620, y: 400, size: 260, state: 'curious' }, { kind: 'partner', x: 840, y: 405, size: 240, state: 'default' }]
    if (s === 'consequence') return [ring(1, '/assets/components/ring-loop-pulse-b.svg'), { kind: 'pet', x: 640, y: 400, size: 260, state: 'connected' }, { kind: 'partner', x: 830, y: 405, size: 240, state: 'pulse' }]
    return [ring(0.5), { kind: 'pet', x: 420, y: 400, size: 260, state: 'curious' }, { kind: 'partner', x: 1000, y: 405, size: 240, state: 'default' }]
  },
})
