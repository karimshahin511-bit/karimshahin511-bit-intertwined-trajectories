import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import { LensEffect } from './optics/LensEffect'
import * as THREE from 'three'
import { attachKeys, attachPointer } from './input'
import { computeStage } from './stage'
import { getStage, useStageMetrics } from './metrics'
import { useJourney } from '../state/store'
import { postFx } from './postfx'
import { emotionFx, stepEmotionFx } from './emotionFx'
import { stepRelational, cameraBeat, setNearness, nearnessFromDistance, anxiety } from './relational'
import { petPair, petToOtherDistance } from '../motion/registry'
import { framingTarget, shot } from './framing'
import { liveView } from './stage'
import { OpticsPass } from './optics/transitions'

/**
 * Display-referred colour: Figma composites in sRGB space, so the Canvas runs `legacy` + `linear`
 * (colour management off, raw sRGB values end to end; textures are NoColorSpace). Blends/glows
 * then match the design 1:1.
 */

/** Keeps the orthographic camera zoom and shared StageMetrics in sync with the canvas size. */
function StageRig() {
  const size = useThree((s) => s.size)
  const camera = useThree((s) => s.camera)
  const setMetrics = useStageMetrics((s) => s.set)
  const base = useRef(1)
  const view = useRef({ zoom: 1, x: 0, y: 0 })
  useEffect(() => {
    const m = computeStage(size.width, size.height)
    base.current = m.scale
    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = m.scale
      camera.updateProjectionMatrix()
    }
    setMetrics(m)
  }, [size.width, size.height, camera, setMetrics])
  // the persistent relational light + heartbeat advance once per frame; the heartbeat is the ONLY camera zoom pulse
  useFrame((_, dt) => {
    const j = useJourney.getState()
    // the closer the Pet is to another light, the faster its heart (every scene)
    setNearness(nearnessFromDistance(petToOtherDistance()))
    if (!j.paused) stepRelational(dt)
    // emotional framing: in a scene the shot tightens on the pair as they come close (src/engine/framing.ts)
    const reduced = j.settings.reducedMotion
    const pair = j.phase === 'scene' && !reduced ? petPair() : { pet: null, other: null }
    const goal = framingTarget(pair.pet, pair.other, anxiety.value, getStage())
    if (!j.paused) {
      // a directed shot is a slow dolly; the automatic framing follows a little quicker
      const k = 1 - Math.exp(-(shot.current ? 0.75 : 1.3) * Math.min(dt, 0.1))
      view.current.zoom += (goal.zoom - view.current.zoom) * k
      view.current.x += (goal.x - view.current.x) * k
      view.current.y += (goal.y - view.current.y) * k
    }
    const beat = cameraBeat(reduced)
    liveView.zoom = view.current.zoom * beat
    liveView.x = view.current.x
    liveView.y = view.current.y
    if (camera instanceof THREE.OrthographicCamera) {
      const z = base.current * liveView.zoom
      if (Math.abs(camera.zoom - z) > 1e-6) {
        camera.zoom = z
        camera.updateProjectionMatrix()
      }
      camera.position.x = liveView.x
      camera.position.y = liveView.y
    }
  })
  return null
}

function Post({ low }: { low: boolean }) {
  const reduced = useJourney((s) => s.settings.reducedMotion)
  const bloom = useRef<{ intensity: number } | null>(null)
  const base = low ? 0.26 : 0.42
  // the soft lens over everything (grain, a chromatic fringe, a touch of blur): the GlowLab look
  const lens = useMemo(() => new LensEffect(), [])
  useEffect(() => () => lens.dispose(), [lens])
  lens.still = reduced
  // scenes ease the bloom through `postFx.bloom` (the opening flight swells it, the moon dims it)
  const { size, viewport } = useThree()
  useFrame((_, dt) => {
    // colour = emotion: one global layer of kicks and tints, applied once to the final composite
    stepEmotionFx(dt, reduced)
    lens.feel(emotionFx, size.width, size.height, viewport.dpr)
    // the bloom breathes with the heart and blooms on the strong moments
    const k = 1 + 0.35 * emotionFx.pulse + emotionFx.bloomKick
    if (bloom.current) bloom.current.intensity = base * Math.max(0.2, Math.min(3, postFx.bloom * k))
  })
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <OpticsPass />
      <Bloom ref={bloom as never} mipmapBlur intensity={base} luminanceThreshold={0.62} luminanceSmoothing={0.3} radius={0.78} />
      <primitive object={lens} />
      <Vignette offset={0.4} darkness={0.32} />
    </EffectComposer>
  )
}

/**
 * R3F canvas host: dpr clamp [1,2] adapted by PerformanceMonitor, ACES + sRGB output,
 * orthographic camera (1 world unit = 1 design px), pointer/keys capture, visibility pause.
 */
export function Host({ children }: { children: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [dpr, setDpr] = useState(1.5)
  const [low, setLow] = useState(false)
  const [visible, setVisible] = useState(typeof document === 'undefined' || !document.hidden)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const offP = attachPointer(el)
    const offK = attachKeys()
    const vis = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', vis)
    return () => {
      offP()
      offK()
      document.removeEventListener('visibilitychange', vis)
    }
  }, [])

  return (
    <div ref={wrap} className="stage" data-testid="stage">
      <Canvas
        orthographic
        linear
        legacy
        dpr={Math.min(2, Math.max(1, dpr))}
        frameloop={visible ? 'always' : 'never'}
        camera={{ position: [0, 0, 100], zoom: 1, near: 0.1, far: 1000 }}
        gl={{ antialias: false, alpha: false, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, outputColorSpace: THREE.LinearSRGBColorSpace }}
        onCreated={({ gl }) => gl.setClearColor('#0d0e10')}
        aria-hidden="true"
        data-testid="canvas"
      >
        <StageRig />
        <PerformanceMonitor
          flipflops={3}
          onChange={({ factor }) => setDpr(Math.round((1 + factor) * 4) / 4)}
          onFallback={() => {
            setDpr(1)
            setLow(true)
          }}
        />
        {children}
        <Post low={low} />
      </Canvas>
    </div>
  )
}
