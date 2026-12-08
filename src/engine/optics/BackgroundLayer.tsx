import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { LightField, type BackdropSource } from '../LightField'
import { loadImageTexture } from '../textures'
import { useJourney } from '../../state/store'

/** One original animated background: the video (webm and/or mp4, first playable wins) and its original poster PNG. */
export interface BackgroundSource {
  /** Original video(s), e.g. ['/assets/backgrounds/scene-2-curiosity.webm', '/assets/backgrounds/scene-2-curiosity.mp4']. */
  video?: string | string[]
  /** Original poster PNG: shown until the first video frame (and kept if the video is missing / reduced motion). */
  poster: string
}

export interface BackgroundLayerProps {
  /** The current background. Changing it crossfades from the previous one (both keep playing during the fade). */
  src: BackgroundSource | null
  /** Crossfade seconds (default 1.4; reduced motion uses 0.5 and holds the poster). */
  crossfade?: number
  opacity?: number
  /** Called once the video of the current background shows its first frame. */
  onVideoReady?: () => void
}

interface Slot {
  key: string
  tex: THREE.Texture | null
  poster: THREE.Texture | null
  video: HTMLVideoElement | null
  alive: boolean
}

const keyOf = (s: BackgroundSource) => `${s.poster}|${[s.video ?? []].flat().join(',')}`

function pickVideo(urls: string[]): string | null {
  const probe = document.createElement('video')
  for (const u of urls) {
    const ext = u.split('?')[0].split('.').pop()?.toLowerCase()
    const type = ext === 'webm' ? 'video/webm; codecs="vp9,vorbis"' : ext === 'mp4' ? 'video/mp4' : ''
    if (!type || probe.canPlayType(type) !== '') return u
  }
  return urls[0] ?? null
}

function disposeSlot(s: Slot) {
  s.alive = false
  s.tex?.dispose()
  if (s.poster && s.poster !== s.tex) s.poster.dispose()
  if (s.video) {
    s.video.pause()
    s.video.removeAttribute('src')
    s.video.load()
  }
}

/**
 * Animated background playback. Plays the ORIGINAL video (muted, loop, playsInline, preload) through a THREE.VideoTexture, with
 * the original poster PNG as the fallback until the first frame. Changing `src` crossfades the two backgrounds while both
 * keep playing, so a transition never freezes the scene. The field it renders is the shared OpticalField (poster mode):
 * the glass of every character refracts this same texture. Pauses with the tab; reduced motion holds the poster.
 * No decorative gradients or lines are added: the optical effects are the only expression of the storyboard's schematics.
 */
export function BackgroundLayer({ src, crossfade = 1.4, opacity = 1, onVideoReady }: BackgroundLayerProps) {
  const source = useRef<BackdropSource>({ a: null, b: null, mix: 0 })
  const cur = useRef<Slot | null>(null)
  const next = useRef<Slot | null>(null)
  const t = useRef(0)
  const readyCb = useRef(onVideoReady)
  readyCb.current = onVideoReady
  const reducedRef = useRef(false)

  useEffect(() => {
    if (!src) return
    const k = keyOf(src)
    if (cur.current?.key === k || next.current?.key === k) return
    const slot: Slot = { key: k, tex: null, poster: null, video: null, alive: true }
    // a slot that is still fading in when another arrives becomes the base immediately
    if (next.current) {
      if (cur.current) disposeSlot(cur.current)
      cur.current = next.current
      next.current = null
      t.current = 0
    }
    if (cur.current) {
      next.current = slot
      t.current = 0
    } else cur.current = slot

    loadImageTexture(src.poster)
      .then((tex) => {
        if (!slot.alive) return tex.dispose()
        slot.poster = tex
        if (!slot.tex) slot.tex = tex
      })
      .catch((e) => console.warn('[background] poster', e))

    const urls = [src.video ?? []].flat()
    if (urls.length && !useJourney.getState().settings.reducedMotion) {
      const v = document.createElement('video')
      v.muted = true
      v.loop = true
      v.playsInline = true
      v.preload = 'auto'
      v.crossOrigin = 'anonymous'
      v.setAttribute('muted', '')
      v.setAttribute('playsinline', '')
      const url = pickVideo(urls)
      if (url) {
        slot.video = v
        const show = () => {
          if (!slot.alive || slot.tex instanceof THREE.VideoTexture) return
          const vt = new THREE.VideoTexture(v)
          vt.colorSpace = THREE.NoColorSpace
          vt.minFilter = THREE.LinearFilter
          vt.generateMipmaps = false
          slot.tex = vt
          readyCb.current?.()
        }
        v.addEventListener('loadeddata', () => {
          v.play().then(show, show)
        })
        v.addEventListener('error', () => console.warn('[background] video unavailable, keeping the poster', url))
        v.src = url
        v.load()
        v.play().catch(() => undefined)
      }
    }
  }, [src])

  useEffect(() => {
    const vis = () => {
      for (const s of [cur.current, next.current]) {
        if (!s?.video) continue
        if (document.hidden) s.video.pause()
        else s.video.play().catch(() => undefined)
      }
    }
    document.addEventListener('visibilitychange', vis)
    return () => {
      document.removeEventListener('visibilitychange', vis)
      if (cur.current) disposeSlot(cur.current)
      if (next.current) disposeSlot(next.current)
      cur.current = next.current = null
    }
  }, [])

  useFrame((_, dt) => {
    const reduced = useJourney.getState().settings.reducedMotion
    if (reduced !== reducedRef.current) {
      reducedRef.current = reduced
      for (const s of [cur.current, next.current]) if (s?.video && reduced) s.video.pause()
    }
    const so = source.current
    const c = cur.current
    const n = next.current
    if (n) {
      if (n.tex) t.current += dt / Math.max(0.2, reduced ? 0.5 : crossfade)
      const m = Math.min(1, t.current)
      so.mix = m * m * (3 - 2 * m)
      if (m >= 1 && n.tex) {
        if (c) disposeSlot(c)
        cur.current = n
        next.current = null
        so.mix = 0
      }
    } else so.mix = 0
    so.a = cur.current?.tex ?? null
    so.b = next.current?.tex ?? null
    if (so.b === null) so.mix = 0
  })

  return <LightField mode="poster" backdrop={source} opacity={opacity} />
}
