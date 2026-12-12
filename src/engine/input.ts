/**
 * Pointer + keyboard input in design (Figma) coordinates.
 * One module-level state object (cheap to read in useFrame) plus tiny buses for gestures and keys.
 */
import { getStage } from './metrics'
import { screenToFigma } from './stage'

export interface InputState {
  /** Pointer in Figma px. */
  x: number
  y: number
  /** Pointer normalised to [-1,1] (x right, y up) over the visible stage. */
  nx: number
  ny: number
  down: boolean
  startX: number
  startY: number
  /** Drag delta since pointer down (Figma px). */
  dx: number
  dy: number
  /** Smoothed pointer speed in Figma px/s. */
  speed: number
  /** True once any pointer movement has been seen. */
  seen: boolean
  keys: Set<string>
  /** Pointers currently down on the stage (touch: fingers). */
  touches: number
}

export const input: InputState = {
  x: 720, y: 450, nx: 0, ny: 0, down: false, startX: 0, startY: 0, dx: 0, dy: 0, speed: 0, seen: false, keys: new Set(), touches: 0,
}

export interface GestureEvent {
  type: 'down' | 'move' | 'up'
  x: number
  y: number
  dx: number
  dy: number
  /** Pointer id target element tag, for scenes that want to ignore UI hits. */
  moved: boolean
  /** Browser timestamp of the originating event (performance.now() clock): when the player acted, not when a busy frame got to it. */
  t?: number
}
type GestureFn = (e: GestureEvent) => void
const gestureSubs = new Set<GestureFn>()
/** Every pointer move, pressed or not (Figma px, browser time): for hover gestures such as stroking a character. */
type MoveFn = (x: number, y: number, t: number) => void
const moveSubs = new Set<MoveFn>()
export function subscribePointerMove(fn: MoveFn): () => void {
  moveSubs.add(fn)
  return () => moveSubs.delete(fn)
}

export function subscribeGesture(fn: GestureFn): () => void {
  gestureSubs.add(fn)
  return () => gestureSubs.delete(fn)
}
const emit = (e: GestureEvent) => gestureSubs.forEach((f) => f(e))

export interface KeyEvt {
  type: 'down' | 'up'
  key: string
  repeat: boolean
  /** Browser timestamp of the originating event (performance.now() clock). */
  t?: number
}
type KeyFn = (e: KeyEvt) => void
const keySubs = new Set<KeyFn>()
export function subscribeKeys(fn: KeyFn): () => void {
  keySubs.add(fn)
  return () => keySubs.delete(fn)
}

/** Number of pointers down changed (1 = a drag, 2 = two fingers). */
type TouchFn = (count: number) => void
const touchSubs = new Set<TouchFn>()
export function subscribeTouches(fn: TouchFn): () => void {
  touchSubs.add(fn)
  return () => touchSubs.delete(fn)
}

export interface PinchEvent {
  type: 'start' | 'move' | 'end'
  /** Centre between the two pointers, Figma px. */
  x: number
  y: number
  /** Ratio of the finger distance to the previous event (1 = no change). */
  scale: number
  /** Centre travel since the previous event, Figma px. */
  dx: number
  dy: number
}
type PinchFn = (e: PinchEvent) => void
const pinchSubs = new Set<PinchFn>()
export function subscribePinch(fn: PinchFn): () => void {
  pinchSubs.add(fn)
  return () => pinchSubs.delete(fn)
}

export interface WheelEvt {
  /** Pointer, Figma px. */
  x: number
  y: number
  /** Normalised to pixels. */
  dx: number
  dy: number
  /** ctrl/meta held (trackpad pinch arrives as ctrl+wheel). */
  pinch: boolean
}
type WheelFn = (e: WheelEvt) => void
const wheelSubs = new Set<WheelFn>()
export function subscribeWheel(fn: WheelFn): () => void {
  wheelSubs.add(fn)
  return () => wheelSubs.delete(fn)
}

let lastT = 0
let lastX = 0
let lastY = 0
const MOVE_THRESHOLD = 6

function update(e: PointerEvent, el: HTMLElement) {
  const rect = el.getBoundingClientRect()
  const m = getStage()
  const p = screenToFigma(e.clientX - rect.left, e.clientY - rect.top, m)
  const now = performance.now()
  const dt = Math.max(1, now - lastT) / 1000
  const sp = Math.hypot(p.x - lastX, p.y - lastY) / dt
  input.speed += (Math.min(sp, 4000) - input.speed) * 0.25
  lastT = now
  lastX = p.x
  lastY = p.y
  input.x = p.x
  input.y = p.y
  input.nx = ((e.clientX - rect.left) / rect.width) * 2 - 1
  input.ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1)
  input.seen = true
  if (input.down) {
    input.dx = p.x - input.startX
    input.dy = p.y - input.startY
  }
}

/** Attach pointer listeners to the canvas container. Returns a detach fn. */
export function attachPointer(el: HTMLElement): () => void {
  // every pointer down on the stage (the primary one drives gestures; a second one drives pinch)
  const pts = new Map<number, { x: number; y: number }>()
  let pinchDist = 0
  let pinchC = { x: 0, y: 0 }
  const figmaOf = (e: PointerEvent) => {
    const rect = el.getBoundingClientRect()
    return screenToFigma(e.clientX - rect.left, e.clientY - rect.top, getStage())
  }
  const pinchState = (): { d: number; c: { x: number; y: number } } | null => {
    if (pts.size < 2) return null
    const [a, b] = [...pts.values()]
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
  }
  const setTouches = () => {
    if (input.touches === pts.size) return
    input.touches = pts.size
    touchSubs.forEach((f) => f(pts.size))
  }
  const down = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    pts.set(e.pointerId, figmaOf(e))
    try { el.setPointerCapture(e.pointerId) } catch { /* synthetic events */ }
    if (pts.size >= 2) {
      const ps = pinchState()!
      pinchDist = ps.d
      pinchC = ps.c
      setTouches()
      pinchSubs.forEach((f) => f({ type: 'start', x: ps.c.x, y: ps.c.y, scale: 1, dx: 0, dy: 0 }))
      return
    }
    update(e, el)
    input.down = true
    input.startX = input.x
    input.startY = input.y
    input.dx = 0
    input.dy = 0
    setTouches()
    emit({ type: 'down', x: input.x, y: input.y, dx: 0, dy: 0, moved: false, t: e.timeStamp })
  }
  const move = (e: PointerEvent) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, figmaOf(e))
    if (pts.size >= 2) {
      const ps = pinchState()!
      const ev: PinchEvent = { type: 'move', x: ps.c.x, y: ps.c.y, scale: ps.d / pinchDist, dx: ps.c.x - pinchC.x, dy: ps.c.y - pinchC.y }
      pinchDist = ps.d
      pinchC = ps.c
      pinchSubs.forEach((f) => f(ev))
      update(e, el)
      return
    }
    update(e, el)
    moveSubs.forEach((f) => f(input.x, input.y, e.timeStamp))
    if (input.down) emit({ type: 'move', x: input.x, y: input.y, dx: input.dx, dy: input.dy, moved: Math.hypot(input.dx, input.dy) > MOVE_THRESHOLD, t: e.timeStamp })
  }
  const up = (e: PointerEvent) => {
    const had = pts.delete(e.pointerId)
    if (had && pts.size === 1) {
      const p = figmaOf(e)
      pinchSubs.forEach((f) => f({ type: 'end', x: p.x, y: p.y, scale: 1, dx: 0, dy: 0 }))
      setTouches()
      return
    }
    setTouches()
    if (!input.down) return
    update(e, el)
    input.down = false
    try { el.releasePointerCapture(e.pointerId) } catch { /* noop */ }
    emit({ type: 'up', x: input.x, y: input.y, dx: input.dx, dy: input.dy, moved: Math.hypot(input.dx, input.dy) > MOVE_THRESHOLD, t: e.timeStamp })
  }
  const wheel = (e: WheelEvent) => {
    if (!wheelSubs.size) return
    const rect = el.getBoundingClientRect()
    const p = screenToFigma(e.clientX - rect.left, e.clientY - rect.top, getStage())
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
    e.preventDefault()
    wheelSubs.forEach((f) => f({ x: p.x, y: p.y, dx: e.deltaX * k, dy: e.deltaY * k, pinch: e.ctrlKey || e.metaKey }))
  }
  el.addEventListener('pointerdown', down)
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
  el.addEventListener('wheel', wheel, { passive: false })
  return () => {
    el.removeEventListener('pointerdown', down)
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
    el.removeEventListener('pointercancel', up)
    el.removeEventListener('wheel', wheel)
    pts.clear()
    input.touches = 0
  }
}

const isTextField = (t: EventTarget | null) => t instanceof HTMLInputElement && (t.type === 'text' || t.type === 'search')

const isInteractiveTarget = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === 'BUTTON' || t.tagName === 'A' || t.tagName === 'INPUT' || t.isContentEditable || t.getAttribute('role') === 'switch')

/** Global key tracking; scenes subscribe through subscribeKeys. Activation keys on focused controls are ignored. */
export function attachKeys(): () => void {
  const dn = (e: KeyboardEvent) => {
    // typing in a text field (the Pet's name) is not a gesture: no key reaches the scenes (the field handles Enter itself)
    if (isTextField(e.target)) return
    if ((e.key === 'Enter' || e.key === ' ') && isInteractiveTarget(e.target)) return
    const k = e.key === ' ' ? 'Space' : e.key
    input.keys.add(k)
    keySubs.forEach((f) => f({ type: 'down', key: k, repeat: e.repeat, t: e.timeStamp }))
  }
  const upk = (e: KeyboardEvent) => {
    const k = e.key === ' ' ? 'Space' : e.key
    input.keys.delete(k)
    keySubs.forEach((f) => f({ type: 'up', key: k, repeat: false, t: e.timeStamp }))
  }
  const blur = () => input.keys.clear()
  window.addEventListener('keydown', dn)
  window.addEventListener('keyup', upk)
  window.addEventListener('blur', blur)
  return () => {
    window.removeEventListener('keydown', dn)
    window.removeEventListener('keyup', upk)
    window.removeEventListener('blur', blur)
  }
}
