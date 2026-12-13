/**
 * Sound engine: one AudioContext, a master gain, named layers that crossfade, and one-shot cues.
 *
 * - The context is created on the first user gesture (browsers keep audio locked until then).
 * - Layers: `layer('scene', 'vinyl')` crossfades whatever the 'scene' layer played into the new sound; `null` fades it out.
 *   Short sounds loop sample-accurately from a decoded buffer; long ones (`stream`) loop from an <audio> element.
 * - Cues: `cue('pop')` plays a decoded buffer once (decoded lazily, cached).
 * - `setEnabled(false)` (the Sound setting) fades everything out and stops new sounds; `setDuck(0.35)` lowers the mix
 *   while paused. Without Web Audio (tests, old browsers) every call is a no-op.
 */
import { SOUND_BY_ID, feel, soundUrl } from './library'

const FADE = 1.4

interface Playing {
  id: string
  gain: GainNode
  stop: (at: number) => void
}

class SoundEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private duck: GainNode | null = null
  private buffers = new Map<string, Promise<AudioBuffer | null>>()
  private layers = new Map<string, Playing>()
  /** What each layer should play (kept while disabled or locked, so enabling resumes the right sounds). */
  private wanted = new Map<string, { id: string; gain: number } | null>()
  private lastCue = new Map<string, number>()
  enabled = false
  volume = 0.85

  /** Create / resume the context: call from a user gesture. */
  unlock(): void {
    if (typeof window === 'undefined') return
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    if (!this.ctx) {
      this.ctx = new AC()
      this.duck = this.ctx.createGain()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.enabled ? this.volume : 0
      this.duck.connect(this.master)
      this.master.connect(this.ctx.destination)
      for (const [name, w] of this.wanted) if (w) this.start(name, w.id, w.gain)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  get unlocked(): boolean {
    return this.ctx != null
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    if (!this.ctx || !this.master) return
    const t = this.ctx.currentTime
    this.master.gain.cancelScheduledValues(t)
    this.master.gain.setTargetAtTime(on ? this.volume : 0, t, 0.25)
  }

  setVolume(v: number): void {
    this.volume = v
    if (this.enabled) this.setEnabled(true)
  }

  /** 1 = full mix, lower while paused or behind a sheet. */
  setDuck(v: number): void {
    if (!this.ctx || !this.duck) return
    this.duck.gain.setTargetAtTime(v, this.ctx.currentTime, 0.3)
  }

  private load(id: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(id)
    if (!p) {
      const ctx = this.ctx
      p = ctx
        ? fetch(soundUrl(id))
            .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
            .then((b) => ctx.decodeAudioData(b))
            .catch(() => null)
        : Promise.resolve(null)
      this.buffers.set(id, p)
    }
    return p
  }

  /** Warm the cache for sounds about to be needed (no sound is played). */
  preload(ids: string[]): void {
    if (!this.ctx) return
    for (const id of ids) if (!SOUND_BY_ID[id]?.stream) void this.load(id)
  }

  /** Play a one-shot. `gap`: ignore repeats of the same cue within this many seconds. */
  cue(asked: string, opts: { gain?: number; rate?: number; gap?: number } = {}): void {
    // the emotional moment is told to the visual layer too, whether or not sound is on
    for (const fn of cueListeners) fn(asked)
    const id = feel(asked)
    if (!id) return
    const def = SOUND_BY_ID[id]
    if (!def || !this.ctx || !this.duck || !this.enabled) return
    const now = this.ctx.currentTime
    if (opts.gap && now - (this.lastCue.get(id) ?? -1e9) < opts.gap) return
    this.lastCue.set(id, now)
    const ctx = this.ctx
    const out = this.duck
    void this.load(id).then((buf) => {
      if (!buf || !this.enabled) return
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.playbackRate.value = opts.rate ?? 1
      const g = ctx.createGain()
      g.gain.value = def.gain * (opts.gain ?? 1)
      src.connect(g).connect(out)
      src.start()
      src.onended = () => g.disconnect()
    })
  }

  /** Crossfade a named layer to a looping sound (or to silence with null). Same id: only the level changes. */
  layer(name: string, asked: string | null, gain = 1): void {
    const id = asked ? feel(asked) : null
    this.wanted.set(name, id ? { id, gain } : null)
    const cur = this.layers.get(name)
    if (cur && id === cur.id) {
      if (this.ctx) cur.gain.gain.setTargetAtTime((SOUND_BY_ID[id]?.gain ?? 0.3) * gain, this.ctx.currentTime, 0.4)
      return
    }
    if (cur && this.ctx) {
      const t = this.ctx.currentTime
      cur.gain.gain.cancelScheduledValues(t)
      cur.gain.gain.setTargetAtTime(0, t, FADE / 3)
      cur.stop(t + FADE * 1.6)
      this.layers.delete(name)
    }
    if (id) this.start(name, id, gain)
  }

  private start(name: string, id: string, gain: number): void {
    const def = SOUND_BY_ID[id]
    const ctx = this.ctx
    const out = this.duck
    if (!def || !ctx || !out) return
    const g = ctx.createGain()
    g.gain.value = 0
    g.connect(out)
    const target = def.gain * gain
    let stopped = false
    const playing: Playing = {
      id,
      gain: g,
      stop: () => {
        stopped = true
      },
    }
    this.layers.set(name, playing)
    if (def.stream && typeof Audio !== 'undefined') {
      const el = new Audio(soundUrl(id))
      el.loop = true
      el.preload = 'auto'
      el.crossOrigin = 'anonymous'
      const node = ctx.createMediaElementSource(el)
      node.connect(g)
      void el.play().catch(() => {})
      g.gain.setTargetAtTime(target, ctx.currentTime, FADE / 3)
      playing.stop = (at) => {
        stopped = true
        window.setTimeout(() => {
          el.pause()
          el.src = ''
          node.disconnect()
          g.disconnect()
        }, Math.max(0, (at - ctx.currentTime) * 1000))
      }
      return
    }
    void this.load(id).then((buf) => {
      if (!buf || stopped || this.layers.get(name) !== playing) {
        g.disconnect()
        return
      }
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.loop = true
      src.connect(g)
      src.start()
      g.gain.setTargetAtTime(target, ctx.currentTime, FADE / 3)
      playing.stop = (at) => {
        stopped = true
        try {
          src.stop(at)
        } catch {
          /* already stopped */
        }
        src.onended = () => g.disconnect()
      }
    })
  }

  /** Every layer that is playing (for tests / the debug hook). */
  get state(): Record<string, string> {
    const o: Record<string, string> = {}
    for (const [k, v] of this.layers) o[k] = v.id
    return o
  }
}

/** Listeners told of every cue asked for (the visual layer reacts to the same emotional moments). */
const cueListeners = new Set<(id: string) => void>()
export function onCue(fn: (id: string) => void): () => void {
  cueListeners.add(fn)
  return () => cueListeners.delete(fn)
}

export const sound = new SoundEngine()
