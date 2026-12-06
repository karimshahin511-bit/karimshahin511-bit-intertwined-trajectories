import { useEffect, useState } from 'react'
import type { Texture } from 'three'
import { loadImageTexture, svgTexture } from '../engine/textures'

/** Texture for a decorative SVG (rasterised) or PNG. Null until loaded. */
export function useSvgTexture(url: string, scale = 2, png = false): Texture | null {
  const [tex, setTex] = useState<Texture | null>(null)
  useEffect(() => {
    let alive = true
    ;(png ? loadImageTexture(url) : svgTexture(url, scale))
      .then((t) => alive && setTex(t))
      .catch((e) => console.warn('[texture]', e))
    return () => {
      alive = false
    }
  }, [url, scale, png])
  return tex
}
