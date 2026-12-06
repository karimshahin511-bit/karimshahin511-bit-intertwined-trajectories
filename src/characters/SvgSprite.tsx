import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getStage } from '../engine/metrics'
import { figmaToWorld } from '../engine/stage'
import { useSvgTexture } from './useSvgTexture'

const QUAD = new THREE.PlaneGeometry(1, 1)

export interface SvgSpriteProps {
  url: string
  /** Centre in Figma px. */
  x: number
  y: number
  /** Size in Figma px. */
  w: number
  h: number
  opacity?: number
  rotation?: number
  /** Easing rate for position/size/opacity (1/s); 0 snaps. */
  ease?: number
  renderOrder?: number
  /** Raster scale of the SVG (texture sharpness). */
  raster?: number
}

/** Any decorative SVG from /assets as a camera-facing sprite (rings, trajectories, ...). */
export function SvgSprite({ url, x, y, w, h, opacity = 1, rotation = 0, ease = 6, renderOrder = 6, raster = 2 }: SvgSpriteProps) {
  const tex = useSvgTexture(url, raster)
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false, opacity: 0 }), [])
  const ref = useRef<THREE.Mesh>(null)
  const cur = useRef({ x, y, w, h, o: 0, init: false })
  const p = useRef({ x, y, w, h, opacity, rotation, ease })
  p.current = { x, y, w, h, opacity, rotation, ease }
  useEffect(() => {
    if (tex) {
      mat.map = tex
      mat.needsUpdate = true
    }
  }, [tex, mat])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame((_, dt) => {
    const m = ref.current
    if (!m) return
    const t = p.current
    const c = cur.current
    const k = !c.init || !t.ease ? 1 : 1 - Math.exp(-t.ease * dt)
    c.init = true
    c.x += (t.x - c.x) * k
    c.y += (t.y - c.y) * k
    c.w += (t.w - c.w) * k
    c.h += (t.h - c.h) * k
    c.o += (t.opacity - c.o) * k
    const w = figmaToWorld(c.x, c.y, getStage())
    m.position.set(w.x, w.y, 0)
    m.scale.set(c.w, c.h, 1)
    m.rotation.z = -t.rotation
    mat.opacity = tex ? c.o : 0
    m.visible = mat.opacity > 0.003
  })
  return (
    <mesh ref={ref} geometry={QUAD} renderOrder={renderOrder}>
      <primitive object={mat} attach="material" />
    </mesh>
  )
}
