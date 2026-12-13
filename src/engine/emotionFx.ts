/**
 * "Soft neon noir" (owner style brief, 2026-12-13): colour is emotion, and the whole frame feels it.
 *
 * A few global values that decay every frame, so any emotional moment can "kick" them. They are read once, on the
 * final composite (src/engine/optics/LensEffect.ts and the bloom in Host): never per object. This is a visual layer
 * only: nothing here changes what a scene does, its timing or its input.
 *
 *  - shake (px): a smooth, decaying sine sway of the whole image (never random jitter);
 *  - flash (0..1) + flashColor: a short additive wash of the emotion's colour;
 *  - bloomKick (0..1): the whole image blooms for a moment;
 *  - spin (s left): a slow dizzy sway of the frame (shock);
 *  - ca: the chromatic split, easing toward the emotion's target (1 calm, ~2 nervous, 2.8 overload);
 *  - drain (0..1): colour drains from the screen, spreading from the centre (loneliness), and comes back with hope;
 *  - tint: the emotion colour of the moment, behind everything and pulsing on the edges with the heartbeat.
 *
 * Kicks come from the moments the story already marks (the emotional sound cues and the beats entered), so the
 * picture and the sound always agree. Reduced motion: no shake, no spin; fades and colour stay.
 */
import { fieldState, type FieldMood } from './field'
import { anxiety, heartbeat, onHeartbeat } from './relational'
import { onNarrative } from '../narrative/events'
import type { BeatId } from '../narrative/storyboard'
import { onCue } from '../sound/engine'

export type Rgb = [number, number, number]
const rgb = (h: string): Rgb => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]

/** Colour = emotion. */
export const EMOTION = {
  love: rgb('#ff7ab2'),
  warmth: rgb('#ffcf6a'),
  calm: rgb('#b9afff'),
  other: rgb('#82b9ff'),
  jealousy: rgb('#ff5848'),
  neutral: rgb('#f0f2ff'),
} as const
export type Emotion = keyof typeof EMOTION

export const emotionFx = {
  shake: 0,
  flash: 0,
  flashColor: [1, 1, 1] as Rgb,
  bloomKick: 0,
  spin: 0,
  /** Current spin angle (rad), eased in and out. */
  angle: 0,
  ca: 1,
  caTarget: 1,
  drain: 0,
  drainTarget: 0,
  /** Eased emotion colour and how strongly it tints the frame. */
  tint: [...EMOTION.neutral] as Rgb,
  tintAmt: 0.35,
  /** 0..1: the ground drifts from #0d0e10 toward #150b11 in romantic / emotional moments. */
  warm: 0,
  /** The final composite offset (px) and rotation (rad) this frame. */
  offset: [0, 0] as [number, number],
  /** The heartbeat envelope, 0..1, for the frame. */
  pulse: 0,
  /** A beat override for the emotion colour (a beat like jealousy holds it while it lasts). */
  beatEmotion: null as Emotion | null,
  reduced: false,
  t: 0,
}

/** What each mood of the field feels like: its colour, its chromatic split and how far the ground warms. */
const MOOD: Record<FieldMood, { e: Emotion; ca: number; warm: number }> = {
  neutral: { e: 'neutral', ca: 1, warm: 0 },
  curious: { e: 'warmth', ca: 1, warm: 0.3 },
  connected: { e: 'love', ca: 1, warm: 0.7 },
  warm: { e: 'love', ca: 1, warm: 1 },
  calm: { e: 'calm', ca: 1, warm: 0.2 },
  wary: { e: 'other', ca: 1.4, warm: 0 },
  tense: { e: 'jealousy', ca: 1.9, warm: 0.2 },
  withdrawn: { e: 'calm', ca: 1, warm: 0 },
}

/** Beats that hold their own colour, drain or chromatic split while they last. */
const BEAT: Partial<Record<BeatId, { e?: Emotion; drain?: number; ca?: number }>> = {
  curiosity: { e: 'warmth' },
  following: { e: 'warmth' },
  connection: { e: 'love' },
  blackhole: { e: 'other', ca: 2.2 },
  overthinking: { e: 'jealousy', ca: 1.8 },
  convergence: { e: 'other', drain: 0.35 },
  rejection: { e: 'other', drain: 0.6 },
  jealousy: { e: 'jealousy', ca: 2 },
  darkness: { e: 'calm', drain: 0.85 },
  withdrawal: { e: 'calm', drain: 0.55 },
  'partner-meeting': { e: 'love' },
  'partner-moments': { e: 'love' },
  'ending-positive': { e: 'warmth' },
  'ending-peaceful': { e: 'calm' },
}
let beatDrain = 0
let beatCa = 0

/** Kick the frame. Values add up and decay on their own. */
export function kick(k: { shake?: number; flash?: number; color?: Emotion; bloom?: number; spin?: number }): void {
  if (k.shake) emotionFx.shake = Math.min(36, emotionFx.shake + k.shake)
  if (k.flash) {
    emotionFx.flash = Math.min(0.6, Math.max(emotionFx.flash, k.flash))
    emotionFx.flashColor = [...EMOTION[k.color ?? 'neutral']]
  }
  if (k.bloom) emotionFx.bloomKick = Math.min(1.2, emotionFx.bloomKick + k.bloom)
  if (k.spin) emotionFx.spin = Math.max(emotionFx.spin, k.spin)
}

/** The emotional cues of the sound library, as light. */
export const CUE_KICK: Readonly<Record<string, Parameters<typeof kick>[0]>> = {
  'heartbeat-boom': { shake: 9, bloom: 0.45, flash: 0.15, color: 'love' },
  'puzzle-click': { shake: 6, bloom: 0.5, flash: 0.3, color: 'love' },
  'moon-expanding': { bloom: 0.7, flash: 0.35, color: 'love' },
  noticing: { bloom: 0.3, flash: 0.15, color: 'love' },
  'its-a-yes': { shake: 5, bloom: 1, flash: 0.45, color: 'warmth' },
  'always-glowing': { bloom: 0.9, flash: 0.4, color: 'warmth' },
  'lights-on': { bloom: 0.6, flash: 0.3, color: 'warmth' },
  'time-stop': { spin: 4.5, shake: 16, flash: 0.2, color: 'other' },
  'someone-else': { shake: 12, flash: 0.3, color: 'jealousy' },
  'stepping-back': { shake: 5, flash: 0.12, color: 'other' },
  shimmer: { bloom: 0.25, flash: 0.1, color: 'neutral' },
  pop: { shake: 3, bloom: 0.15 },
  'ui-close': { shake: 4 },
  breathing: { bloom: 0.2, flash: 0.1, color: 'calm' },
  'to-the-stars': { bloom: 0.5, flash: 0.15, color: 'neutral' },
}

const vibrate = (ms: number | number[]) => {
  if (emotionFx.reduced) return
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* not supported here: silently ignored */
  }
}

/** Start listening to the story's moments; returns the cleanup. Mount once (App). */
export function startEmotionFx(): () => void {
  const offCue = onCue((id) => {
    const k = CUE_KICK[id]
    if (!k) return
    kick(k)
    if ((k.shake ?? 0) >= 9) vibrate([18, 40, 26])
  })
  const offNarr = onNarrative((e) => {
    if (e.type === 'beat-enter') {
      const b = BEAT[e.beat]
      emotionFx.beatEmotion = b?.e ?? null
      beatDrain = b?.drain ?? 0
      beatCa = b?.ca ?? 0
    } else if (e.type === 'beat-exit') resetEmotionBeat()
    else if (e.type === 'hold-complete') kick({ bloom: 0.5, flash: 0.25, color: emotionFx.beatEmotion ?? 'love' })
    else if (e.type === 'tap') kick({ shake: 3, bloom: 0.1 })
  })
  // a strong, anxious heart shakes the frame a little on every beat
  const offBeat = onHeartbeat((_n, amp) => {
    if (anxiety.value > 0.4) kick({ shake: 2 + 6 * anxiety.value * amp })
  })
  return () => {
    offCue()
    offNarr()
    offBeat()
  }
}

/** Leaving a scene: the beat colours and drains let go. */
export function resetEmotionBeat(): void {
  emotionFx.beatEmotion = null
  beatDrain = 0
  beatCa = 0
}

/** Ease and decay everything. Call once per frame with real dt (s). */
export function stepEmotionFx(dt: number, reduced: boolean): void {
  const h = Math.min(Math.max(dt, 0), 0.1)
  const f = emotionFx
  f.reduced = reduced
  f.t += h
  const mood = MOOD[fieldState.mood] ?? MOOD.neutral
  const e = f.beatEmotion ?? mood.e
  const want = EMOTION[e]
  const k = 1 - Math.exp(-2 * h) // ~0.5 s to a new colour
  for (let i = 0; i < 3; i++) f.tint[i] += (want[i] - f.tint[i]) * k
  f.tintAmt += ((e === 'neutral' ? 0.25 : 0.55) - f.tintAmt) * k
  f.warm += ((e === 'love' ? Math.max(0.6, mood.warm) : mood.warm) - f.warm) * k
  // chromatic split: calm 1, nervous ~2, overload 2.8
  f.caTarget = Math.min(2.8, Math.max(mood.ca, beatCa, 1 + 1.6 * anxiety.value + 0.8 * fieldState.tension))
  f.ca += (f.caTarget - f.ca) * (1 - Math.exp(-1.5 * h))
  f.drainTarget = Math.max(beatDrain, fieldState.mood === 'withdrawn' ? 0.4 : 0)
  f.drain += (f.drainTarget - f.drain) * (1 - Math.exp(-1.2 * h)) // eased over about a second
  // decay the kicks
  f.shake *= Math.exp(-h * 4.2)
  f.flash *= Math.exp(-h * 2.6)
  f.bloomKick *= Math.exp(-h * 2)
  if (f.shake < 0.05) f.shake = 0
  f.pulse = heartbeat.pulse
  // smooth sine sway, never random jitter; a constant low tremble while anxious
  const s = reduced ? 0 : f.shake + 1.2 * anxiety.value
  const t = f.t
  f.offset[0] = (s * (Math.sin(t * 61) + 0.6 * Math.sin(t * 37 + 1))) / 1.6
  f.offset[1] = (s * (Math.sin(t * 53 + 2) + 0.6 * Math.sin(t * 43))) / 1.6
  // dizziness: a slow sway of the frame, easing in and out
  f.spin = Math.max(0, f.spin - h)
  const sw = reduced ? 0 : Math.min(1, f.spin / 1.2) * Math.min(1, (4.5 - Math.min(4.5, f.spin)) / 0.6 + 0.2)
  f.angle += (Math.sin(t * 1.8) * 0.1 * sw - f.angle) * (1 - Math.exp(-3 * h))
}
