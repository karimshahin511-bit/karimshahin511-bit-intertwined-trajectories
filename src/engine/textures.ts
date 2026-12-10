/**
 * SVG -> THREE texture pipeline. The original Figma SVG exports are rasterised once
 * (browser SVG engine, so their gaussian blurs and gradients are reproduced exactly) and
 * cached. Character SVGs are split into body and eye layers so eyes can blink/look.
 */
import * as THREE from 'three'

const rasterCache = new Map<string, Promise<HTMLCanvasElement>>()
const texCache = new Map<string, THREE.CanvasTexture>()
const layerCache = new Map<string, Promise<CharacterLayers>>()
const layerReady = new Map<string, CharacterLayers>()

/** Synchronous access to already-rasterised layers (avoids a fallback flash on remount). */
export const peekLayers = (url: string): CharacterLayers | undefined => layerReady.get(url)

export interface CharacterLayers {
  body: THREE.Texture
  eyes: THREE.Texture
  /** viewBox size = art box in design px at 1:1. */
  width: number
  height: number
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Failed to rasterise ' + url.slice(0, 80)))
    img.src = url
  })
}

function toTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.NoColorSpace
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

function drawSvgText(svg: string, w: number, h: number): Promise<HTMLCanvasElement> {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  return loadImage(url)
    .then((img) => {
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(w))
      c.height = Math.max(1, Math.round(h))
      const ctx = c.getContext('2d')!
      ctx.drawImage(img, 0, 0, c.width, c.height)
      return c
    })
    .finally(() => URL.revokeObjectURL(url))
}

async function fetchSvg(url: string): Promise<string> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${r.status} ${url}`)
  return r.text()
}

function viewBoxOf(doc: Document): { w: number; h: number } {
  const vb = doc.documentElement.getAttribute('viewBox')?.split(/\s+/).map(Number) ?? [0, 0, 168, 168]
  return { w: vb[2], h: vb[3] }
}

function sized(doc: Document, w: number, h: number): string {
  const root = doc.documentElement
  root.setAttribute('width', String(w))
  root.setAttribute('height', String(h))
  return new XMLSerializer().serializeToString(doc)
}

/** Rasterise a whole SVG file at `scale` x its natural size. */
export function rasterSvg(url: string, scale = 2): Promise<HTMLCanvasElement> {
  const key = `${url}@${scale}`
  let p = rasterCache.get(key)
  if (!p) {
    p = fetchSvg(url).then((txt) => {
      const doc = new DOMParser().parseFromString(txt, 'image/svg+xml')
      const { w, h } = viewBoxOf(doc)
      return drawSvgText(sized(doc, w * scale, h * scale), w * scale, h * scale)
    })
    rasterCache.set(key, p)
  }
  return p
}

export async function svgTexture(url: string, scale = 2): Promise<THREE.CanvasTexture> {
  const key = `${url}@${scale}`
  const hit = texCache.get(key)
  if (hit) return hit
  const t = toTexture(await rasterSvg(url, scale))
  texCache.set(key, t)
  return t
}

export interface PaddedTexture {
  tex: THREE.CanvasTexture
  /** Unpadded viewBox size (symbol units). */
  w: number
  h: number
  pad: number
}

const paddedCache = new Map<string, Promise<PaddedTexture>>()

/** Rasterise an SVG with `pad` extra units on every side so blurs/glows are not clipped. `drop`: element ids to leave out. */
export function paddedSvgTexture(url: string, scale = 0.6, pad = 120, drop: string[] = []): Promise<PaddedTexture> {
  const key = `${url}@${scale}@${pad}@${drop.join('|')}`
  let p = paddedCache.get(key)
  if (!p) {
    p = fetchSvg(url).then(async (txt) => {
      const doc = new DOMParser().parseFromString(txt, 'image/svg+xml')
      for (const id of drop) doc.querySelectorAll(`[id="${id}"]`).forEach((el) => el.remove())
      const { w, h } = viewBoxOf(doc)
      doc.documentElement.setAttribute('viewBox', `${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`)
      const cw = (w + pad * 2) * scale
      const ch = (h + pad * 2) * scale
      const canvas = await drawSvgText(sized(doc, cw, ch), cw, ch)
      return { tex: toTexture(canvas), w, h, pad }
    })
    paddedCache.set(key, p)
  }
  return p
}

export function svgSize(url: string): Promise<{ w: number; h: number }> {
  return fetchSvg(url).then((txt) => viewBoxOf(new DOMParser().parseFromString(txt, 'image/svg+xml')))
}

const isEye = (el: Element) => el.getAttribute('id') === 'Eye L' || el.getAttribute('id') === 'Eye R'

/** Character SVG split into body (everything but eyes) and eyes (glow-filtered eye pills only). */
export function characterLayers(url: string, scale = 2): Promise<CharacterLayers> {
  let p = layerCache.get(url)
  if (!p) {
    p = fetchSvg(url).then(async (txt) => {
      const bodyDoc = new DOMParser().parseFromString(txt, 'image/svg+xml')
      const eyesDoc = new DOMParser().parseFromString(txt, 'image/svg+xml')
      const { w, h } = viewBoxOf(bodyDoc)
      const art = (d: Document) => d.getElementById('Art') ?? d.querySelector('g[id="Art"]')
      const bodyArt = art(bodyDoc)
      if (bodyArt) [...bodyArt.children].filter(isEye).forEach((el) => el.remove())
      const eyesArt = art(eyesDoc)
      if (eyesArt) [...eyesArt.children].filter((el) => !isEye(el)).forEach((el) => el.remove())
      const [bc, ec] = await Promise.all([
        drawSvgText(sized(bodyDoc, w * scale, h * scale), w * scale, h * scale),
        drawSvgText(sized(eyesDoc, w * scale, h * scale), w * scale, h * scale),
      ])
      const out = { body: toTexture(bc), eyes: toTexture(ec), width: w, height: h }
      layerReady.set(url, out)
      return out
    })
    layerCache.set(url, p)
  }
  return p
}

export function loadImageTexture(url: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(
      url,
      (t) => {
        t.colorSpace = THREE.NoColorSpace
        t.minFilter = THREE.LinearMipmapLinearFilter
        t.generateMipmaps = true
        t.anisotropy = 1 // a full-screen blurred poster gains nothing from it; anisotropic sampling produced NaN (black) blocks on software GL
        resolve(t)
      },
      undefined,
      reject,
    )
  })
}

/** Release every cached GPU texture (call on full teardown / HMR). */
export function disposeTextureCache(): void {
  texCache.forEach((t) => t.dispose())
  texCache.clear()
  layerCache.forEach((p) => p.then((l) => { l.body.dispose(); l.eyes.dispose() }).catch(() => {}))
  layerCache.clear()
  layerReady.clear()
  paddedCache.forEach((p) => p.then((l) => l.tex.dispose()).catch(() => {}))
  paddedCache.clear()
  rasterCache.clear()
}
