/**
 * Stand-in renderers for the relational light, driven only by `relational` (read-only here). The optics
 * engine owns lensing / fracture / fade; this aura (own + shared + accent) stays the kit's renderer; the narrative keeps writing targets with
 * `setRelational` and nothing in the scenes has to change.
 */
import { relational } from '../../engine/relational'
import { LiveAura } from './visuals'

interface XY {
  x: number
  y: number
}

/**
 * The accent of the other's colour around the Pet's original aura (a soft glow, never a drawn line) (strength = relational.accent), the light the two share
 * between them (relational.shared) and the Pet's own luminous field (relational.individual, in the Pet's own colour).
 */
export function RelationalAura({ pet, other, size = 300 }: { pet: () => XY; other?: () => XY | null; size?: number }) {
  const accent = () => {
    const p = pet()
    return { x: p.x, y: p.y, size: size * (1.02 + 0.1 * relational.intensity), opacity: Math.min(0.7, relational.accent * 0.8), radius: 0.4, fill: 0.3, ring: 0 }
  }
  const shared = () => {
    const p = pet()
    const o = other?.()
    const x = o ? (p.x + o.x) / 2 : p.x
    const y = o ? (p.y + o.y) / 2 : p.y
    const d = o ? Math.hypot(o.x - p.x, o.y - p.y) : 0
    return { x, y, size: 380 + d * 0.9, opacity: relational.shared * (0.25 + 0.55 * relational.coherence), radius: 0.3, fill: 0.55, ring: 0 }
  }
  const own = () => {
    const p = pet()
    return { x: p.x, y: p.y, size: size * 1.7, opacity: 0.55 * relational.individual, radius: 0.3, fill: 0.4, ring: 0.1 }
  }
  return (
    <>
      <LiveAura get={own} color={relational.ownColor} renderOrder={2} />
      <LiveAura get={shared} color="#ffd9f0" renderOrder={3} />
      <LiveAura get={accent} color={relational.accentColor} renderOrder={4} />
    </>
  )
}
