import { useEffect, useRef, useState } from 'react'
import { VOICES, type Voice } from './voices'

/**
 * Sound board (open with `?soundboard`). A separate page to test an audio identity before any sound goes into the
 * experience (faculty review 2026-12-10). One ambient bed at a time, cues on demand, one master level.
 */
export function Soundboard() {
  const ctxRef = useRef<AudioContext | null>(null)
  const outRef = useRef<GainNode | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  const [bed, setBed] = useState<string | null>(null)
  const [level, setLevel] = useState(0.7)

  const ensure = () => {
    if (!ctxRef.current) {
      const ctx = new AudioContext()
      const out = ctx.createGain()
      out.gain.value = level
      // a gentle limiter so nothing on the board can be loud
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -18
      comp.ratio.value = 8
      out.connect(comp).connect(ctx.destination)
      ctxRef.current = ctx
      outRef.current = out
    }
    void ctxRef.current.resume()
    return { ctx: ctxRef.current, out: outRef.current! }
  }
  useEffect(() => {
    if (outRef.current) outRef.current.gain.value = level
  }, [level])
  useEffect(
    () => () => {
      stopRef.current?.()
      void ctxRef.current?.close()
    },
    [],
  )

  const play = (v: Voice) => {
    const { ctx, out } = ensure()
    if (v.kind === 'cue') {
      v.play(ctx, out)
      return
    }
    stopRef.current?.()
    stopRef.current = null
    if (bed === v.id) {
      setBed(null)
      return
    }
    stopRef.current = v.play(ctx, out)
    setBed(v.id)
  }

  const group = (kind: Voice['kind']) => VOICES.filter((v) => v.kind === kind)
  return (
    <main className="soundboard" data-testid="soundboard">
      <h1>Sound board</h1>
      <p className="soundboard__lead">An audio identity to test before sound enters the experience: one quiet bed, a few cues of light.</p>
      {(['ambient', 'cue'] as const).map((k) => (
        <section key={k}>
          <h2>{k === 'ambient' ? 'Ambient (one at a time)' : 'Cues'}</h2>
          <ul>
            {group(k).map((v) => (
              <li key={v.id}>
                <button type="button" className={`btn ${bed === v.id ? 'btn--primary' : 'btn--secondary'}`} aria-pressed={k === 'ambient' ? bed === v.id : undefined} onClick={() => play(v)} data-testid={`sb-${v.id}`}>
                  {v.label}
                </button>
                <span className="soundboard__use">{v.use}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <label className="soundboard__level">
        Level
        <input type="range" min={0} max={1} step={0.05} value={level} onChange={(e) => setLevel(Number(e.target.value))} />
      </label>
    </main>
  )
}
