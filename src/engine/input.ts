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
}

export const input: InputState = {
  x: 720, y: 450, nx: 0, ny: 0, down: false, startX: 0, startY: 0, dx: 0, dy: 0, speed: 0, seen: false, keys: new Set(),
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
  const down = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    update(e, el)
    input.down = true
    input.startX = input.x
    input.startY = input.y
    input.dx = 0
    input.dy = 0
    try { el.setPointerCapture(e.pointerId) } catch { /* synthetic events */ }
    emit({ type: 'down', x: input.x, y: input.y, dx: 0, dy: 0, moved: false, t: e.timeStamp })
  }
  const move = (e: PointerEvent) => {
    update(e, el)
    if (input.down) emit({ type: 'move', x: input.x, y: input.y, dx: input.dx, dy: input.dy, moved: Math.hypot(input.dx, input.dy) > MOVE_THRESHOLD, t: e.timeStamp })
  }
  const up = (e: PointerEvent) => {
    if (!input.down) return
    update(e, el)
    input.down = false
    try { el.releasePointerCapture(e.pointerId) } catch { /* noop */ }
    emit({ type: 'up', x: input.x, y: input.y, dx: input.dx, dy: input.dy, moved: Math.hypot(input.dx, input.dy) > MOVE_THRESHOLD, t: e.timeStamp })
  }
  el.addEventListener('pointerdown', down)
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
  return () => {
    el.removeEventListener('pointerdown', down)
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
    el.removeEventListener('pointercancel', up)
  }
}

const isInteractiveTarget = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === 'BUTTON' || t.tagName === 'A' || t.tagName === 'INPUT' || t.isContentEditable || t.getAttribute('role') === 'switch')

/** Global key tracking; scenes subscribe through subscribeKeys. Activation keys on focused controls are ignored. */
export function attachKeys(): () => void {
  const dn = (e: KeyboardEvent) => {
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
