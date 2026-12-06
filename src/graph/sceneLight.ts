/**
 * The colour of a scene's light, read from its own backdrop (the poster): luminance-weighted so the bright band, not
 * the dark ground, decides. Cached; loaded on demand (hover / visited), never all at once.
 */
import { SCENE_META } from '../data/journey'

const FALLBACK = '#a9c7e8'
const cache = new Map<number, string>()
const inflight = new Map<number, Promise<string>>()

export const sceneLightCached = (scene: number): string | null => cache.get(scene) ?? null

/** Pure: luminance-weighted average of RGBA pixel data, lifted to a readable light. */
export function lightFromPixels(data: ArrayLike<number>): string {
  let r = 0
  let g = 0
  let b = 0
  let w = 0
  for (let i = 0; i + 3 < data.length; i += 4) {
    const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255
    const wt = lum * lum * lum + 1e-4
    r += data[i] * wt
    g += data[i + 1] * wt
    b += data[i + 2] * wt
    w += wt
  }
  if (w <= 0) return FALLBACK
  r /= w
  g /= w
  b /= w
  const m = Math.max(r, g, b, 1)
  const k = 232 / m
  const hex = (v: number) => Math.round(Math.min(255, v * k)).toString(16).padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}`
}

export function loadSceneLight(scene: number): Promise<string> {
  const hit = cache.get(scene)
  if (hit) return Promise.resolve(hit)
  const run = inflight.get(scene)
  if (run) return run
  const url = SCENE_META[scene - 1]?.poster
  if (!url || typeof Image === 'undefined') return Promise.resolve(FALLBACK)
  const p = new Promise<string>((resolve) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        c.width = c.height = 24
        const g = c.getContext('2d', { willReadFrequently: true })!
        g.drawImage(img, 0, 0, 24, 24)
        const hex = lightFromPixels(g.getImageData(0, 0, 24, 24).data)
        cache.set(scene, hex)
        resolve(hex)
      } catch {
        resolve(FALLBACK)
      }
    }
    img.onerror = () => resolve(FALLBACK)
    img.src = url
  }).finally(() => inflight.delete(scene))
  inflight.set(scene, p)
  return p
}
