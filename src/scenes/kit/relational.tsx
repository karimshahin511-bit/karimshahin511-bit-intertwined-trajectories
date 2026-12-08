/**
 * Stand-in renderers for the relational light, driven only by `relational` (read-only here). INTEGRATE(optics): the optics
 * engineer's relational-light uniforms (material, aura, environment) replace these; the narrative keeps writing targets with
 * `setRelational` and nothing in the scenes has to change.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { relational } from '../../engine/relational'
import { getStage } from '../../engine/metrics'
import { figmaToWorld } from '../../engine/stage'
import { useJourney } from '../../state/store'
import { LiveAura } from './visuals'

interface XY {
  x: number
  y: number
}

/**
 * The accent of the other's colour around the Pet's original aura (strength = relational.accent), the light the two share
 * between them (relational.shared) and the Pet's own luminous field (relational.individual, in the Pet's own colour).
 */
export function RelationalAura({ pet, other, size = 300 }: { pet: () => XY; other?: () => XY | null; size?: number }) {
  const accent = () => {
    const p = pet()
    return { x: p.x, y: p.y, size: size * (1.02 + 0.1 * relational.intensity), opacity: Math.min(1, relational.accent * 1.1), radius: 0.44, fill: 0.04, ring: 0.95 }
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

/**
 * Black hole stand-in: a dark disc with a slow ring at a point (relational.absorb = how far it has emerged). It darkens what is
 * behind it; the shared light is absorbed by the narrative lowering `shared`. INTEGRATE(optics): real lensing / absorption.
 */
export function BlackHoleStandIn({ at, size = 560 }: { at: () => XY; size?: number }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')!
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    r.addColorStop(0, 'rgba(0,0,0,0.96)')
    r.addColorStop(0.45, 'rgba(0,0,0,0.78)')
    r.addColorStop(0.78, 'rgba(8,8,16,0.25)')
    r.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 256, 256)
    g.strokeStyle = 'rgba(150,150,170,0.45)'
    g.lineWidth = 3
    g.beginPath()
    for (let i = 0; i <= 90; i++) {
      const a = i * 0.14
      const rad = 14 + i * 1.18
      const x = 128 + Math.cos(a) * rad
      const y = 128 + Math.sin(a) * rad
      if (i) g.lineTo(x, y)
      else g.moveTo(x, y)
    }
    g.stroke()
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }), [tex])
  useEffect(
    () => () => {
      tex.dispose()
      mat.dispose()
    },
    [tex, mat],
  )
  const geo = useMemo(() => new THREE.PlaneGeometry(1, 1), [])
  const ref = useRef<THREE.Mesh>(null)
  const spin = useRef(0)
  useFrame((_, dt) => {
    const m = ref.current
    if (!m) return
    const reduced = useJourney.getState().settings.reducedMotion
    if (!reduced && !useJourney.getState().paused) spin.current += dt * 0.35 * relational.absorb
    const p = at()
    const w = figmaToWorld(p.x, p.y, getStage())
    const s = size * (0.25 + 0.75 * relational.absorb)
    m.position.set(w.x, w.y, 0)
    m.scale.set(s, s, 1)
    m.rotation.z = -spin.current
    mat.opacity = Math.min(1, relational.absorb * 1.2)
    m.visible = mat.opacity > 0.01
  })
  return <mesh ref={ref} geometry={geo} material={mat} renderOrder={9} />
}
