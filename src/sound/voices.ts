/**
 * Sound board voices (faculty review 2026-12-10: test an audio identity on a sound board BEFORE adding sound to the
 * experience; a restrained ambient layer plus a few cues tied to light and to emotionally significant actions; sound
 * highlights moments, it does not carry the story). Everything is synthesised in the browser (Web Audio): no recorded or
 * third-party material. Each voice is one small function so the team can compare, keep or drop it.
 */
export interface Voice {
  id: string
  label: string
  /** What it would accompany in the experience. */
  use: string
  kind: 'ambient' | 'cue'
  /** Start the voice. Ambient voices loop until the returned stop() is called; cues stop by themselves. */
  play(ctx: AudioContext, out: AudioNode): () => void
}

const now = (ctx: AudioContext) => ctx.currentTime

/** A soft envelope on a gain node (no clicks). */
function env(ctx: AudioContext, g: GainNode, peak: number, attack: number, hold: number, release: number, at = now(ctx)): number {
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(peak, at + attack)
  g.gain.setValueAtTime(peak, at + attack + hold)
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + release)
  return at + attack + hold + release
}

function tone(ctx: AudioContext, out: AudioNode, freq: number, type: OscillatorType, peak: number, attack: number, hold: number, release: number, at = now(ctx), detune = 0): number {
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.value = freq
  o.detune.value = detune
  o.connect(g).connect(out)
  const end = env(ctx, g, peak, attack, hold, release, at)
  o.start(at)
  o.stop(end + 0.05)
  return end
}

/** A slowly breathing pad: detuned sines through a low-pass whose cutoff breathes (the light's own breath, ~0.1 Hz). */
function pad(freqs: number[], cutoff: number, breathHz: number, level: number) {
  return (ctx: AudioContext, out: AudioNode) => {
    const master = ctx.createGain()
    master.gain.setValueAtTime(0.0001, now(ctx))
    master.gain.exponentialRampToValueAtTime(level, now(ctx) + 3)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = cutoff
    lp.Q.value = 0.4
    const lfo = ctx.createOscillator()
    const lfoG = ctx.createGain()
    lfo.frequency.value = breathHz
    lfoG.gain.value = cutoff * 0.35
    lfo.connect(lfoG).connect(lp.frequency)
    lp.connect(master).connect(out)
    const oscs = freqs.flatMap((f) =>
      [-6, 5].map((d) => {
        const o = ctx.createOscillator()
        o.type = 'sine'
        o.frequency.value = f
        o.detune.value = d
        const g = ctx.createGain()
        g.gain.value = 1 / (freqs.length * 2)
        o.connect(g).connect(lp)
        o.start()
        return o
      }),
    )
    lfo.start()
    return () => {
      const t = now(ctx)
      master.gain.cancelScheduledValues(t)
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), t)
      master.gain.exponentialRampToValueAtTime(0.0001, t + 2)
      for (const o of [...oscs, lfo]) o.stop(t + 2.1)
    }
  }
}

/** Filtered noise: a faint air / dust bed. */
function air(level: number, centre: number) {
  return (ctx: AudioContext, out: AudioNode) => {
    const len = ctx.sampleRate * 2
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    let b = 0
    for (let i = 0; i < len; i++) {
      b = 0.98 * b + 0.02 * (Math.random() * 2 - 1) // brown-ish
      d[i] = b * 3
    }
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = centre
    bp.Q.value = 0.6
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now(ctx))
    g.gain.exponentialRampToValueAtTime(level, now(ctx) + 3)
    src.connect(bp).connect(g).connect(out)
    src.start()
    return () => {
      const t = now(ctx)
      g.gain.cancelScheduledValues(t)
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2)
      src.stop(t + 2.1)
    }
  }
}

const once = (fn: (ctx: AudioContext, out: AudioNode) => void) => (ctx: AudioContext, out: AudioNode) => {
  fn(ctx, out)
  return () => {}
}

export const VOICES: Voice[] = [
  // ---- ambient beds (one at a time, very low)
  { id: 'amb-void', kind: 'ambient', label: 'Void', use: 'Intro, Graph World: the empty universe', play: pad([55, 82.4], 420, 0.08, 0.12) },
  { id: 'amb-warm', kind: 'ambient', label: 'Warm field', use: 'Curiosity, Connection, Shared moments', play: pad([110, 164.8, 220], 900, 0.1, 0.09) },
  { id: 'amb-cold', kind: 'ambient', label: 'Cold air', use: 'Rejection, Darkness, Withdrawal', play: air(0.05, 380) },
  // ---- cues: light and emotionally significant actions only
  {
    id: 'cue-touch', kind: 'cue', label: 'Touch of light', use: 'A tap that lights something (a node, a light found in the crowd)',
    play: once((ctx, out) => {
      tone(ctx, out, 880, 'sine', 0.08, 0.005, 0.02, 0.9)
      tone(ctx, out, 1320, 'sine', 0.03, 0.005, 0.01, 0.6)
    }),
  },
  {
    id: 'cue-meet', kind: 'cue', label: 'Two lights meet', use: 'Connection: the colours align (balanced light)',
    play: once((ctx, out) => {
      const t = now(ctx)
      tone(ctx, out, 440, 'sine', 0.06, 0.4, 0.4, 2.2, t)
      tone(ctx, out, 554.4, 'sine', 0.05, 0.4, 0.4, 2.2, t + 0.18)
      tone(ctx, out, 659.3, 'sine', 0.04, 0.5, 0.4, 2.6, t + 0.36)
    }),
  },
  {
    id: 'cue-hold', kind: 'cue', label: 'Holding on', use: 'A hold that fills (rising, ends when the hold completes)',
    play: once((ctx, out) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      const t = now(ctx)
      o.frequency.setValueAtTime(220, t)
      o.frequency.exponentialRampToValueAtTime(440, t + 2.5)
      o.connect(g).connect(out)
      env(ctx, g, 0.06, 0.6, 1.6, 0.8, t)
      o.start(t)
      o.stop(t + 3.1)
    }),
  },
  {
    id: 'cue-letgo', kind: 'cue', label: 'Letting go', use: 'Overthinking: a memory flicked away for good',
    play: once((ctx, out) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      const t = now(ctx)
      o.type = 'triangle'
      o.frequency.setValueAtTime(660, t)
      o.frequency.exponentialRampToValueAtTime(1760, t + 0.35)
      o.connect(g).connect(out)
      env(ctx, g, 0.04, 0.01, 0.05, 0.45, t)
      o.start(t)
      o.stop(t + 0.6)
    }),
  },
  {
    id: 'cue-absorb', kind: 'cue', label: 'Light absorbed', use: 'The black hole takes the shared light',
    play: once((ctx, out) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      const lp = ctx.createBiquadFilter()
      const t = now(ctx)
      o.type = 'sawtooth'
      o.frequency.setValueAtTime(180, t)
      o.frequency.exponentialRampToValueAtTime(38, t + 3)
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(1200, t)
      lp.frequency.exponentialRampToValueAtTime(90, t + 3)
      o.connect(lp).connect(g).connect(out)
      env(ctx, g, 0.07, 0.3, 1.5, 1.6, t)
      o.start(t)
      o.stop(t + 3.6)
    }),
  },
  {
    id: 'cue-jealous', kind: 'cue', label: 'Jealous flare', use: 'Jealousy: the flare when the pair is seen (dissonant, short)',
    play: once((ctx, out) => {
      const t = now(ctx)
      tone(ctx, out, 392, 'triangle', 0.04, 0.05, 0.25, 0.9, t)
      tone(ctx, out, 415.3, 'triangle', 0.035, 0.05, 0.25, 0.9, t)
    }),
  },
  {
    id: 'cue-return', kind: 'cue', label: 'Light returns', use: 'Withdrawal: a breath, or a loop traced around yourself',
    play: once((ctx, out) => {
      const t = now(ctx)
      tone(ctx, out, 293.7, 'sine', 0.05, 0.8, 0.3, 1.8, t)
      tone(ctx, out, 440, 'sine', 0.035, 1.0, 0.3, 1.8, t + 0.2)
    }),
  },
]
