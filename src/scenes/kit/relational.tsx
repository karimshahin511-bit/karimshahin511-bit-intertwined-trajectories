/**
 * Stand-in renderers for the relational light, driven only by `relational` (read-only here). The optics
 * engine owns lensing / fracture / fade; this aura (own + shared + accent) stays the kit's renderer; the narrative keeps writing targets with
 * `setRelational` and nothing in the scenes has to change.
 */
import { useRef } from 'react'
import { heartbeat, relational } from '../../engine/relational'
import { useJourney } from '../../state/store'
import { GlowLayer, type Put } from './fx'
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
    return { x: p.x, y: p.y, size: size * 1.7, opacity: 0.55 * relational.individual, radius: 0.3, fill: 0.4, ring: 0 }
  }
  return (
    <>
      <LiveAura get={own} color={relational.ownColor} renderOrder={2} />
      <LiveAura get={shared} color="#ffd9f0" renderOrder={3} />
      <LiveAura get={accent} color={relational.accentColor} renderOrder={4} />
    </>
  )
}

/**
 * The COMMON LIGHT (group review 2026-12-12): the light the two build together, made visible as one thing of its own. It
 * is born of both colours (half the Pet's own, half the other's accent, meeting in a bright core) and its size and
 * brightness are `relational.shared`: built in Curiosity and Connection, dimmed by the black hole, still there through
 * the doubt (left by the Pet's side when the other is gone), going out with the rejection; a new connection builds a new
 * one in the partner's colour. It sits between the two, a little above, and breathes with the heartbeat. Pure light.
 */
export function CommonLight({ a, b, renderOrder = 6 }: { a: () => XY; b?: () => XY | null; renderOrder?: number }) {
  const at = useRef({ x: 0, y: 0, init: false })
  const fill = (put: Put, dt: number) => {
    const s = relational.shared
    const p = a()
    const o = b?.() ?? null
    // between the two (a little above them); alone, it stays at the Pet's shoulder, what is left of it
    const tx = o ? (p.x + o.x) / 2 : p.x + 150
    const ty = (o ? (p.y + o.y) / 2 : p.y) - (o ? 150 : 130)
    const c = at.current
    if (!c.init) Object.assign(c, { x: tx, y: ty, init: true })
    const k = 1 - Math.exp(-3 * dt)
    c.x += (tx - c.x) * k
    c.y += (ty - c.y) * k
    if (s <= 0.01) return
    const beat = useJourney.getState().settings.reducedMotion ? 0 : heartbeat.pulse
    const r = (70 + 150 * s) * (1 + 0.08 * beat)
    const own = useJourney.getState().petColor ?? relational.ownColor
    // the two colours it is made of, leaning toward the one each came from
    const dx = o ? Math.sign(p.x - o.x) || 1 : -1
    put(c.x, c.y, r * 2.6, 0.22 * s, '#fff2e6')
    put(c.x + dx * r * 0.2, c.y, r * 1.5, 0.6 * s, own)
    put(c.x - dx * r * 0.2, c.y, r * 1.5, 0.6 * s, relational.accentColor)
    put(c.x, c.y, r * 0.42, Math.min(1, 0.4 + 0.45 * s), '#ffffff')
  }
  return <GlowLayer count={4} fill={fill} renderOrder={renderOrder} additive />
}
