import { useStageMetrics } from '../engine/metrics'
import type { GenesisStepId } from '../data/journey'

/**
 * Gesture hints drawn with the Figma ghost-gesture assets (a pale light that performs the gesture) instead of words.
 * drag: the light travels 160 px along its angle (drag-a -> drag-b); tap: a ring opens (tap-a -> tap-b); hold: the light swells
 * (hold-a -> hold-b). Pinch on touch screens: two drags that converge. Reduced motion holds phase a (tokens.json).
 */
type Kind = 'drag' | 'tap' | 'hold'
interface Spec {
  kind: Kind
  /** Light centre in Figma px, and the travel angle in degrees (0 = right, 90 = down). */
  x: number
  y: number
  angle?: number
}

const coarse = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches

function specs(step: GenesisStepId, touch: boolean): Spec[] {
  switch (step) {
    case 'shape':
      return [{ kind: 'drag', x: 905, y: 450, angle: 0 }]
    case 'look':
      return [{ kind: 'drag', x: 400, y: 640, angle: 0 }]
    case 'zoom':
      return touch
        ? [
            { kind: 'drag', x: 560, y: 290, angle: 45 },
            { kind: 'drag', x: 880, y: 610, angle: 225 },
          ]
        : [{ kind: 'drag', x: 1000, y: 300, angle: 90 }]
    case 'crowd':
      return [{ kind: 'hold', x: 960, y: 450 }]
    case 'time':
      return [{ kind: 'tap', x: 720, y: 450 }]
    default:
      return []
  }
}

export function Ghost({ step }: { step: GenesisStepId }) {
  const m = useStageMetrics((s) => s.m)
  const list = specs(step, coarse() || m.portrait)
  if (!list.length) return null
  const k = Math.max(0.6, Math.min(1.4, m.scale * 1.6))
  return (
    <div className="ghosts" aria-hidden="true" data-testid="ghost" data-kind={list[0].kind}>
      {list.map((g, i) => {
        const left = m.width / 2 + (g.x - 720) * m.scale * m.compress
        const top = m.height / 2 + (g.y - 450) * m.scale
        // the art is 240 x 120 with its light at (40 | 120, 60): pivot the box on the light
        const px = g.kind === 'drag' ? 40 : 120
        return (
          <div key={i} className={`ghost ghost--${g.kind}`} style={{ left, top, ['--gk' as string]: k, ['--ga' as string]: `${g.angle ?? 0}deg` }}>
            <img src={`/assets/components/ghost-gesture-${g.kind}-a.svg`} alt="" width={240} height={120} style={{ left: -px, top: -60, transformOrigin: `${px}px 60px` }} draggable={false} />
          </div>
        )
      })}
    </div>
  )
}
