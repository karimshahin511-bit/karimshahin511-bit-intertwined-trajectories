import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { LightField, type GenesisFieldParams } from './LightField'
import { GlowPoints } from '../graph/GlowPoints'
import { getStage } from './metrics'
import { createRng } from '../motion/rng'
import { useJourney } from '../state/store'

/**
 * The shared glass-and-light world. Every world that is not a poster (landing, Graph World, the reveal) sits in the same
 * indigo void with the same soft wake light and the same drifting dust as the intro flight; the posters (scenes) get the
 * dust too. One post-processing profile (Host) and one set of glow materials do the rest.
 */
export const ATMOSPHERE = {
  /** Same ink and light the genesis director settles on (see GenesisWorld). */
  ink: '#525cb8',
  light: '#bdcccc',
}

/** The last field values of the previous world (the genesis director writes it), so the next world's void eases from there, not from nothing. */
export const atmosphereCarry = { cy: 450, voidOpacity: 0.12, lightOpacity: 0.15, lightSize: 260, valid: false }

const N = 90

/** Slowly drifting dust motes: cool white-blue with a few warm ones, twinkling. Pure decoration, world space. */
export function DustMotes({ opacity = 1, count = N }: { opacity?: number; count?: number }) {
  const dots = useMemo(() => new GlowPoints(N, 0.6), [])
  const seeds = useMemo(() => {
    const r = createRng(4141)
    return Array.from({ length: N }, () => ({ x: (r.next() - 0.5) * 1700, y: (r.next() - 0.5) * 1000, s: 2 + r.next() * 3.2, p: r.next() * 6.28, f: 0.15 + r.next() * 0.35, w: r.next() < 0.18, d: r.next() }))
  }, [])
  const op = useRef(opacity)
  op.current = opacity
  useEffect(() => () => dots.dispose(), [dots])
  useFrame(({ clock }) => {
    const t = useJourney.getState().settings.reducedMotion ? 0 : clock.elapsedTime
    const st = getStage()
    for (let i = 0; i < N; i++) {
      const d = seeds[i]
      if (i >= count) {
        dots.set(i, 0, 0, 0, 0, '#fff')
        continue
      }
      // wrap slowly upward / sideways
      const x = ((d.x + 720 + t * (4 + 6 * d.d) + 1700 * 4) % 1700) - 850
      const y = ((d.y + 500 - t * (3 + 5 * d.d) + 1000 * 4) % 1000) - 500
      const tw = 0.55 + 0.45 * Math.sin(t * d.f * 2 + d.p)
      dots.set(i, x * st.compress, y, d.s, (0.1 + 0.2 * d.d) * tw * op.current, d.w ? '#f2c27a' : '#dce0ff')
    }
    dots.commit(st.scale)
  })
  return <primitive object={dots.points} renderOrder={2} />
}

/**
 * Soft neon noir: ambient life at all times. Faint stars twinkle across the dark, a few of them flaring into four-point
 * sparkles now and then. Far behind everything, they move with the world but never ask for attention.
 */
const STARS = 36
export function TwinkleStars({ opacity = 1 }: { opacity?: number }) {
  const dots = useMemo(() => new GlowPoints(STARS, 0.5, true), [])
  const seeds = useMemo(() => {
    const r = createRng(9127)
    return Array.from({ length: STARS }, () => ({ x: (r.next() - 0.5) * 1680, y: (r.next() - 0.5) * 980, s: 7 + r.next() * 9, p: r.next() * 6.28, f: 0.4 + r.next() * 0.9, warm: r.next() < 0.2 }))
  }, [])
  const op = useRef(opacity)
  op.current = opacity
  useEffect(() => () => dots.dispose(), [dots])
  useFrame(({ clock }) => {
    const t = useJourney.getState().settings.reducedMotion ? 0 : clock.elapsedTime
    const st = getStage()
    for (let i = 0; i < STARS; i++) {
      const d = seeds[i]
      const tw = 0.5 + 0.5 * Math.sin(t * d.f + d.p)
      // now and then a star flares into a sparkle
      const flare = Math.pow(Math.max(0, Math.sin(t * d.f * 0.37 + d.p * 3)), 24)
      dots.set(i, d.x * st.compress, d.y, d.s * (1 + 1.2 * flare), (0.06 + 0.16 * tw + 0.5 * flare) * op.current, d.warm ? '#ffcf6a' : '#f0f2ff')
    }
    dots.commit(st.scale)
  })
  return <primitive object={dots.points} renderOrder={1} />
}

/** The indigo void + wake light of the intro, held still for the worlds after it. */
export function Atmosphere({ light = 0.06, size = 520, voidOpacity = 0.13, cy = 450, dust = 1 }: { light?: number; size?: number; voidOpacity?: number; cy?: number; dust?: number }) {
  const c = atmosphereCarry
  const field = useRef<GenesisFieldParams>({ cx: 720, cy: c.valid ? c.cy : cy, voidOpacity: c.valid ? c.voidOpacity : voidOpacity, lightOpacity: c.valid ? c.lightOpacity : light, lightSize: c.valid ? c.lightSize : size, ink: ATMOSPHERE.ink, lightCol: ATMOSPHERE.light })
  const tgt = useRef({ cy, voidOpacity, light, size })
  tgt.current = { cy, voidOpacity, light, size }
  useFrame((_, dt) => {
    const f = field.current
    const t = tgt.current
    const k = useJourney.getState().settings.reducedMotion ? 1 : 1 - Math.exp(-1.8 * dt)
    f.cy += (t.cy - f.cy) * k
    f.voidOpacity += (t.voidOpacity - f.voidOpacity) * k
    f.lightOpacity += (t.light - f.lightOpacity) * k
    f.lightSize += (t.size - f.lightSize) * k
  })
  return (
    <>
      <LightField mode="genesis" genesis={field} />
      <DustMotes opacity={dust} />
    </>
  )
}
