/**
 * Scene-local helpers shared by scenes 02-05 (kept inside the scene folders on purpose; see report for
 * suggested promotion to src/scenes/). A tiny step machine, a unified pointer+keyboard intent stream and a
 * live-following aura.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { input, subscribeGesture, subscribeKeys } from '../../engine/input'
import { getStage } from '../../engine/metrics'
import { figmaToWorld } from '../../engine/stage'
import { createAuraMaterial } from '../../shaders'
import type { StageVariant } from '../../state/store'
import type { SceneApi } from '../api'

/* ------------------------------------------------------------------ step machine */

export type Timer<S extends string> = [seconds: number, next: S | 'done']

export interface StepMachineOpts<S extends string> {
  initial: S
  /** step -> [seconds, next]. `done` calls onDone() (scene settled). */
  timers: Partial<Record<S, Timer<S>>>
  /** Per-step gate: a timer only runs while this returns true (e.g. "while holding"). */
  gate?: (s: S) => boolean
  onDone: () => void
  paused: boolean
}

export interface StepMachine<S extends string> {
  step: S
  stepRef: React.MutableRefObject<S>
  /** Seconds spent in the current step. */
  time: React.MutableRefObject<number>
  /** Seconds since the last user input (reset by `touch()`). */
  idle: React.MutableRefObject<number>
  go(s: S): void
  touch(): void
  /** True once a `done` timer fired. */
  done: React.MutableRefObject<boolean>
}

export function useStepMachine<S extends string>(o: StepMachineOpts<S>): StepMachine<S> {
  const [step, setStep] = useState<S>(o.initial)
  const stepRef = useRef<S>(o.initial)
  const time = useRef(0)
  const idle = useRef(0)
  const done = useRef(false)
  const opts = useRef(o)
  opts.current = o
  const go = useCallback((s: S) => {
    if (stepRef.current === s) return
    stepRef.current = s
    time.current = 0
    setStep(s)
  }, [])
  const touch = useCallback(() => {
    idle.current = 0
  }, [])
  useFrame((_, dt) => {
    const c = opts.current
    if (c.paused) return
    const d = Math.min(dt, 1) // wall-clock timing even when the frame rate sags
    idle.current += d
    const s = stepRef.current
    const t = c.timers[s]
    if (!t) return
    if (c.gate && !c.gate(s)) return
    time.current += d
    if (time.current >= t[0]) {
      if (t[1] === 'done') {
        time.current = -1e9 // fire once
        done.current = true
        c.onDone()
      } else go(t[1])
    }
  })
  return { step, stepRef, time, idle, go, touch, done }
}

/** Mirror a step into the store stage variant + narration. */
export function useStageSync<S extends string>(api: SceneApi, step: S, stageOf: (s: S) => StageVariant, narrative: Record<string, string>) {
  const { setStage, narrate } = api
  useEffect(() => {
    setStage(stageOf(step))
    narrate(narrative[step] ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, setStage, narrate])
}

/* ------------------------------------------------------------------ intents */

export interface Intent {
  type: 'right' | 'left' | 'up' | 'down' | 'select' | 'tap' | 'holdStart' | 'holdEnd'
  /** Figma px (pointer position; last known for keys). */
  x: number
  y: number
  src: 'key' | 'pointer'
  /** Pointer speed (px/s) at the time of the intent. */
  speed?: number
}

const STEP_PX = 110
const HOLD_MS = 320
const TAP_PX = 14
const DRAG_PX = 60

/**
 * One intent stream from pointer (mouse + touch) and keyboard.
 * Pointer: swipes emit right/left/up/down (repeating every STEP_PX of travel), a short press is a `tap`,
 * a press held still past HOLD_MS is holdStart .. holdEnd. Keys: arrows, Enter (select), Space hold.
 */
export function useIntents(fn: (i: Intent) => void, enabled = true): void {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    if (!enabled) return
    const emit = (i: Intent) => ref.current(i)
    const holders = new Set<string>()
    const hold = (id: string, on: boolean, x: number, y: number, src: Intent['src']) => {
      const was = holders.size > 0
      if (on) holders.add(id)
      else holders.delete(id)
      const now = holders.size > 0
      if (!was && now) emit({ type: 'holdStart', x, y, src })
      if (was && !now) emit({ type: 'holdEnd', x, y, src })
    }
    let timer: number | undefined
    let pointerHeld = false
    let travelled = false
    let levels = { r: 0, l: 0, u: 0, d: 0 }
    let last = { x: 720, y: 450 }
    const offG = subscribeGesture((e) => {
      last = { x: e.x, y: e.y }
      if (e.type === 'down') {
        travelled = false
        pointerHeld = false
        levels = { r: 0, l: 0, u: 0, d: 0 }
        window.clearTimeout(timer)
        timer = window.setTimeout(() => {
          if (!travelled) {
            pointerHeld = true
            hold('pointer', true, last.x, last.y, 'pointer')
          }
        }, HOLD_MS)
      } else if (e.type === 'move') {
        if (Math.hypot(e.dx, e.dy) > TAP_PX && !pointerHeld) {
          travelled = true
          window.clearTimeout(timer)
        }
        if (pointerHeld && Math.hypot(e.dx, e.dy) > DRAG_PX) {
          // a hold that turns into a clear drag is a swipe after all
          pointerHeld = false
          travelled = true
          hold('pointer', false, e.x, e.y, 'pointer')
        }
        if (pointerHeld || !travelled) return
        const sp = input.speed
        const mk = (type: Intent['type']): Intent => ({ type, x: e.x, y: e.y, src: 'pointer', speed: sp })
        const lr = Math.floor(e.dx / STEP_PX)
        const ll = Math.floor(-e.dx / STEP_PX)
        const lu = Math.floor(-e.dy / STEP_PX)
        const ld = Math.floor(e.dy / STEP_PX)
        // Dominant axis only, so a diagonal wobble is not two intents.
        const horiz = Math.abs(e.dx) >= Math.abs(e.dy)
        if (horiz) {
          while (levels.r < lr) { levels.r++; emit(mk('right')) }
          while (levels.l < ll) { levels.l++; emit(mk('left')) }
        } else {
          while (levels.u < lu) { levels.u++; emit(mk('up')) }
          while (levels.d < ld) { levels.d++; emit(mk('down')) }
        }
      } else if (e.type === 'up') {
        window.clearTimeout(timer)
        if (pointerHeld) {
          pointerHeld = false
          hold('pointer', false, e.x, e.y, 'pointer')
        } else if (!travelled && Math.hypot(e.dx, e.dy) <= TAP_PX) {
          emit({ type: 'tap', x: e.x, y: e.y, src: 'pointer' })
        }
      }
    })
    const offK = subscribeKeys((e) => {
      const at = { x: last.x, y: last.y, src: 'key' as const }
      if (e.type === 'down') {
        if (e.repeat) return
        if (e.key === 'ArrowRight') emit({ type: 'right', ...at })
        else if (e.key === 'ArrowLeft') emit({ type: 'left', ...at })
        else if (e.key === 'ArrowUp') emit({ type: 'up', ...at })
        else if (e.key === 'ArrowDown') emit({ type: 'down', ...at })
        else if (e.key === 'Enter') emit({ type: 'select', ...at })
        else if (e.key === 'Space') hold('key', true, last.x, last.y, 'key')
      } else if (e.key === 'Space') hold('key', false, last.x, last.y, 'key')
    })
    return () => {
      window.clearTimeout(timer)
      offG()
      offK()
    }
  }, [enabled])
}

/* ------------------------------------------------------------------ live aura */

export interface LiveAuraState {
  x: number
  y: number
  /** Quad size in Figma px. */
  size: number
  opacity: number
  /** Ring radius as a fraction of the quad. */
  radius?: number
  fill?: number
  ring?: number
}

/** Aura (radial fill + hairline ring) whose placement is read from `get()` every frame. */
export function LiveAura({ get, color = '#a9c7e8', renderOrder = 5 }: { get: () => LiveAuraState; color?: string; renderOrder?: number }) {
  const mat = useMemo(() => createAuraMaterial(color), [color])
  const geo = useMemo(() => new THREE.PlaneGeometry(1, 1), [])
  useEffect(
    () => () => {
      mat.dispose()
      geo.dispose()
    },
    [mat, geo],
  )
  const ref = useRef<THREE.Mesh>(null)
  const cur = useRef({ x: 0, y: 0, size: 1, o: 0, r: 0.34, f: 0.3, ring: 0.3, init: false })
  useFrame((_, dt) => {
    const m = ref.current
    if (!m) return
    const t = get()
    const c = cur.current
    const k = c.init ? 1 - Math.exp(-6 * dt) : 1
    c.init = true
    c.x += (t.x - c.x) * k
    c.y += (t.y - c.y) * k
    c.size += (t.size - c.size) * k
    c.o += (t.opacity - c.o) * k
    c.r += ((t.radius ?? 0.34) - c.r) * k
    c.f += ((t.fill ?? 0.35) - c.f) * k
    c.ring += ((t.ring ?? 0.4) - c.ring) * k
    const w = figmaToWorld(c.x, c.y, getStage())
    m.position.set(w.x, w.y, 0)
    m.scale.set(c.size, c.size, 1)
    mat.uniforms.uRadius.value = c.r
    mat.uniforms.uOpacity.value = c.o
    mat.uniforms.uSoft.value = 0.3 // avoids the undefined smoothstep(1,1,x) edge
    mat.uniforms.uFill.value = c.f
    mat.uniforms.uRingAlpha.value = c.ring
    m.visible = c.o > 0.003
  })
  return (
    <mesh ref={ref} geometry={geo} renderOrder={renderOrder} frustumCulled={false}>
      <primitive object={mat} attach="material" />
    </mesh>
  )
}

/** After `delay` seconds of no input in a start-like step, a hint may show (Figma hintDelayed 9-12 s). */
export function useHintDelay(idle: React.MutableRefObject<number>, delay = 9): boolean {
  const [on, setOn] = useState(false)
  useFrame(() => {
    const v = idle.current > delay
    if (v !== on) setOn(v)
  })
  return on
}
