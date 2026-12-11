import { useEffect, useState } from 'react'
import { sound } from './engine'
import { SOUNDS, type SoundDef } from './library'

/**
 * Sound board (open with `?soundboard`): the group's whole library ("music and sound effects v1"), grouped by its
 * storyboard phase, played through the same engine as the experience. Beds and loops toggle (one bed and one loop at a
 * time, crossfaded); cues play once. Each row says where the prototype uses the sound.
 */
export function Soundboard() {
  const [on, setOn] = useState<Record<'bed' | 'loop', string | null>>({ bed: null, loop: null })
  const [level, setLevel] = useState(0.85)
  useEffect(() => {
    sound.setEnabled(true)
    return () => {
      sound.layer('board-bed', null)
      sound.layer('board-loop', null)
    }
  }, [])
  useEffect(() => sound.setVolume(level), [level])

  const play = (d: SoundDef) => {
    sound.unlock()
    sound.setEnabled(true)
    if (d.kind === 'cue') {
      sound.cue(d.id)
      return
    }
    const slot = d.kind
    const next = on[slot] === d.id ? null : d.id
    sound.layer(`board-${slot}`, next)
    setOn((o) => ({ ...o, [slot]: next }))
  }

  const groups = [...new Set(SOUNDS.map((s) => s.group))]
  return (
    <main className="soundboard" data-testid="soundboard">
      <h1>Sound board</h1>
      <p className="soundboard__lead">The group’s library, as the prototype plays it. Beds and loops toggle, one of each at a time; cues play once.</p>
      {groups.map((g) => (
        <section key={g}>
          <h2>{g}</h2>
          <ul>
            {SOUNDS.filter((s) => s.group === g).map((d) => {
              const pressed = d.kind !== 'cue' ? on[d.kind] === d.id : undefined
              return (
                <li key={d.id}>
                  <button type="button" className={`btn ${pressed ? 'btn--primary' : 'btn--secondary'}`} aria-pressed={pressed} onClick={() => play(d)} data-testid={`sb-${d.id}`}>
                    {d.label}
                  </button>
                  <span className="soundboard__kind">{d.kind}</span>
                  <span className="soundboard__use">{d.use}</span>
                </li>
              )
            })}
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
