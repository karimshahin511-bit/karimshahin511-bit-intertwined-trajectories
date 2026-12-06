import { useEffect, useState } from 'react'
import { characterLayers, peekLayers, type CharacterLayers } from '../engine/textures'

/** Load (and cache) the body/eye layers for a character SVG. Null until ready. */
export function useLayers(url: string): { url: string; layers: CharacterLayers } | null {
  const [state, setState] = useState<{ url: string; layers: CharacterLayers } | null>(() => {
    const l = peekLayers(url)
    return l ? { url, layers: l } : null
  })
  useEffect(() => {
    let alive = true
    characterLayers(url)
      .then((layers) => alive && setState({ url, layers }))
      .catch((e) => console.warn('[characters]', e))
    return () => {
      alive = false
    }
  }, [url])
  return state
}
