/**
 * The group's sound library ("music and sound effects v1"), re-encoded for the web in public/assets/sound/<id>.mp3.
 *
 * `group` is the folder of the original library (its storyboard phase); `use` says where the prototype plays it.
 * Kinds:
 *  - bed:  ambience under a whole phase or scene, looped, crossfaded in and out by the director;
 *  - loop: a loop tied to a gesture or a moment (plays while it lasts);
 *  - cue:  a one-shot.
 * `stream`: long files are streamed from an <audio> element instead of decoded whole into memory.
 * `gain`: the level that sits right in the mix (0..1), before the master volume.
 */
export type SoundKind = 'bed' | 'loop' | 'cue'

export interface SoundDef {
  id: string
  label: string
  group: string
  kind: SoundKind
  gain: number
  use: string
  stream?: boolean
}

const S = (id: string, label: string, group: string, kind: SoundKind, gain: number, use: string, stream = false): SoundDef => ({ id, label, group, kind, gain, use, stream })

export const SOUNDS: SoundDef[] = [
  S('base', 'Base', 'Always present', 'bed', 0.32, 'Under the whole experience, from Begin', true),
  S('ui-hover', 'Hovering on buttons', 'Always present', 'cue', 0.18, 'Pointer over a button or a graph node'),
  S('ui-confirm', 'Confirm choices', 'Always present', 'cue', 0.4, 'A button pressed (Continue, Begin, a node)'),
  S('ui-text', 'Text appearing', 'Always present', 'cue', 0.14, 'A narrative line appears'),
  S('heartbeat', 'Heartbeat', 'Always present', 'loop', 0.4, 'Darkness: while the light is gone; and on every beat when the Pet is anxious (with the camera pulse)'),

  S('city', 'City ambient', '0 · Midnight fireworks', 'bed', 0.3, 'Landing page', true),
  S('cheering', 'Crowd cheering', '0 · Midnight fireworks', 'loop', 0.3, 'Not used yet: the prototype has no fireworks scene'),
  S('fireworks', 'Fireworks', '0 · Midnight fireworks', 'cue', 0.4, 'Not used yet: the prototype has no fireworks scene'),
  S('to-the-stars', 'Turning to the stars', '0 · Midnight fireworks', 'cue', 0.5, 'Begin: leaving the landing for the sky'),

  S('shimmer', 'Initial shimmer', '1 · Intro', 'cue', 0.55, 'Genesis: the small light wakes (touch to wake)'),
  S('moon-expanding', 'Moon expanding', '1 · Intro', 'cue', 0.5, 'Genesis: its light opens outward'),
  S('light-travelling', 'Light travelling', '1 · Intro', 'cue', 0.5, 'Genesis: a thread of light slips out (drag down)'),
  S('planet-rising', 'Planet rising', '1 · Intro', 'cue', 0.45, 'Genesis: the light takes its place before shaping'),
  S('lights-on', 'Lights turning on', '1 · Intro', 'cue', 0.5, 'Genesis: the view widens into the graph'),

  S('shaping', 'Shaping', '2 · Shaping', 'loop', 0.45, 'Shaping the Pet: plays while an edge is stretched'),

  S('key-tap', 'Keyboard tapping', '3 · Name', 'cue', 0.35, 'Naming the Pet: every key typed'),
  S('name-confirm', 'Confirm', '3 · Name', 'cue', 0.5, 'Naming the Pet: name and colour confirmed'),

  S('void', 'Void ambient', '4+5 · Lonely, zoom out', 'bed', 0.4, 'Zoom out, the path, Graph World', true),
  S('scroll-out', 'Scroll out', '4+5 · Lonely, zoom out', 'cue', 0.45, 'Zoom out: the first scroll or pinch'),

  S('crowd', 'Crowd noise', '6 · Crowd', 'bed', 0.38, 'The crowd of lights', true),
  S('time-stop', 'Time stopping', '6 · Crowd', 'cue', 0.55, 'The crowd: holding slows time down'),
  S('noticing', 'Noticing the partner', '6 · Crowd', 'cue', 0.55, 'The crowd: one light stands out'),
  S('whoosh', 'Whoosh passing by', '6 · Crowd', 'cue', 0.3, 'The crowd: a light rushing past'),

  S('vinyl', 'Vinyl', '7 · First meet', 'bed', 0.22, 'Curiosity (scene 2)'),
  S('pop', 'Popping the interests', '7 · First meet', 'cue', 0.45, 'Curiosity: approaching; Shared moments: a moment lights up'),
  S('heartbeat-boom', 'Heartbeat boom', '7 · First meet', 'cue', 0.5, 'Their lights touch (Curiosity, Connection, Real meeting)'),
  S('turns-warm', 'Everything turns warm', '7 · First meet', 'bed', 0.36, 'Following and Connection: the warmth between them'),

  S('puzzle-drag', 'Dragging the puzzle piece', '8 · Meet again', 'loop', 0.35, 'Connection: while the hold weaves them together'),
  S('puzzle-click', 'Puzzle clicking', '8 · Meet again', 'cue', 0.45, 'Connection: the hold completes; Shared moments: two moments link'),
  S('chatting', 'Funny chatting', '8 · Meet again', 'cue', 0.4, 'Connection: the pulse is answered'),

  S('tension', 'Tension rising', '9 · Overthinking', 'bed', 0.36, 'Overthinking (scene 4)'),
  S('overwhelm', 'Overwhelming noise', '9 · Overthinking', 'bed', 0.16, 'Overthinking: the noise of the mind, underneath', true),
  S('scribbling', 'Pencil scribbling', '9 · Overthinking', 'loop', 0.18, 'Overthinking: under the memories'),
  S('notification', 'Notification pop', '9 · Overthinking', 'cue', 0.4, 'Overthinking: a disturbance is touched'),
  S('ui-close', 'UI close', '9 · Overthinking', 'cue', 0.45, 'Overthinking: a memory flicked away for good'),
  S('breathing', 'Calm breathing', '9 · Overthinking', 'cue', 0.5, 'Withdrawal: a breath that brings the light back'),

  S('someone-else', 'Noticing them with someone else', '10 · Someone else', 'cue', 0.55, 'Rejection: jealousy, the pair is seen'),
  S('party', 'Party music through the wall', '10 · Someone else', 'bed', 0.3, 'Rejection: jealousy'),
  S('stepping-back', 'Stepping back', '10 · Someone else', 'cue', 0.45, 'Rejection: the other withdraws'),

  S('courage', 'Building up the courage', '11 · Courage', 'bed', 0.36, 'Reflection: the question after Withdrawal'),
  S('waiting-clock', 'Clock ticking, waiting', '11 · Courage', 'loop', 0.22, 'Reflection: while the question waits'),
  S('message-sent', 'Message sent', '11 · Courage', 'cue', 0.55, 'Reflection: an answer is given'),
  S('its-a-yes', "It's a yes", '11 · Courage', 'cue', 0.55, 'Reflection: Yes'),

  S('clock', 'Clock ticking', '12 · Date day', 'loop', 0.2, 'Shared moments (scene 8)'),
  S('clock-fast', 'Clock fast forward', '12 · Date day', 'loop', 0.3, 'Rejection: days passing while the signals go unanswered'),
  S('restaurant', 'Restaurant chatter', '12 · Date day', 'bed', 0.3, 'Real meeting (scene 7)'),
  S('candle', 'Candle blow out', '12 · Date day', 'cue', 0.45, 'Shared moments: the evening ends'),

  S('empty-room', 'Empty room', '13 · Alone', 'bed', 0.42, 'Darkness and Withdrawal', true),
  S('sad-song', 'Sad song', '13 · Alone', 'bed', 0.26, 'Withdrawal (scene 6)'),
  S('bulb', 'Light bulb flickering', '13 · Alone', 'loop', 0.3, 'Darkness: the one light on the triangle'),

  S('water', 'Calm water', '14 · Glow, final', 'bed', 0.3, 'Ending and the final reveal', true),
  S('water-touch', 'Touching water', '14 · Glow, final', 'cue', 0.45, 'Ending: each moment passed on the path'),
  S('always-glowing', 'You were always glowing', '14 · Glow, final', 'cue', 0.55, 'The final reveal'),
]

/**
 * Only emotional sound: the realistic recordings (a city, a crowd, a restaurant, a party, clocks, a keyboard,
 * chatter, notifications, water) are not played. Each is replaced by an abstract sound of the same feeling, or by
 * silence (null). Applied by the engine to every cue and bed, so nothing realistic can slip through.
 */
export const EMOTIONAL: Readonly<Record<string, string | null>> = {
  city: 'void',
  crowd: 'void',
  cheering: null,
  fireworks: null,
  vinyl: 'turns-warm',
  restaurant: 'turns-warm',
  party: 'tension',
  clock: null,
  'clock-fast': null,
  'waiting-clock': null,
  'empty-room': null,
  bulb: null,
  water: 'turns-warm',
  'key-tap': null,
  chatting: 'heartbeat-boom',
  notification: 'pop',
  scribbling: null,
  candle: 'shimmer',
  'message-sent': 'ui-confirm',
  'water-touch': 'pop',
  'puzzle-drag': null,
  'puzzle-click': 'heartbeat-boom',
}

/** The sound actually played for an id: itself, its emotional stand-in, or null (silence). */
export const feel = (id: string): string | null => (id in EMOTIONAL ? EMOTIONAL[id] : id)

export const SOUND_BY_ID: Record<string, SoundDef> = Object.fromEntries(SOUNDS.map((s) => [s.id, s]))

export const soundUrl = (id: string): string => `${import.meta.env.BASE_URL ?? '/'}assets/sound/${id}.mp3`
