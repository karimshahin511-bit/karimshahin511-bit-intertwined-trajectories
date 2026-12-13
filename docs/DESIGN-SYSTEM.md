# Design system: Intertwined Trajectories

Everything visual and interactive that the code uses, in one place. Each section names the file that holds the real
values: if this page and the code disagree, the code is right and this page needs updating.

## Style: soft neon noir (owner brief, 2026-12-13)

A minimalist, cinematic light-line style: glowing light on darkness, finished like night-time film. Colour carries
emotion. It is a visual layer only: mechanics, story, text and timing are unchanged.

| Emotion | Colour | Where it shows |
|---|---|---|
| Love | `#ff7ab2` | connection, the partner, the light answering |
| Warmth, hope | `#ffcf6a` | curiosity, the yes, the ending |
| Calm, self | `#b9afff` | darkness, withdrawal, the peaceful ending |
| The other | `#82b9ff` | the black hole, the rejection |
| Jealousy, anger | `#ff5848` | overthinking, jealousy |
| Neutral | `#f0f2ff` (rim `#b2c0e8`) | everything else |

- Ground `#0d0e10`, warming toward `#150b11` in romantic moments.
- `src/engine/emotionFx.ts`: global kicks that decay every frame (shake, flash, bloom, spin, chromatic split, colour
  drain, emotion tint), fired by the moments the story already marks (its emotional sound cues and the beats).
  Read once on the final composite (`LensEffect`, the bloom in `Host`). Reduced motion: no shake, no spin.
- Type: Inter Tight (self-hosted), 300 for large text, 400 for small UI, never bold.
- Narration: centred near the top, large and light, soft white `#fff6fb` with a faint pink glow, fading in from a blur.
- Hints and buttons are pills: dark translucent `rgba(18,16,28,.62)`, a 1 px line `rgba(255,225,240,.4)`, a backdrop
  blur, a slow pink glow, a small animated line icon. Hints stay beside the character they are about.
- Ambient life: faint twinkling stars (four-point sparkles now and then) and drifting dust in every scene.

## 1. Principle: light is the only language

The interface is made of light on a near-black void. A control is a word (or a dot) of light; its state is how brightly
it glows. No borders, fills, outlines, blurred panels or drop shadows. Characters lead; backgrounds step back.
Minimal on-screen text; the story is told by movement and gesture.

## 2. Colour (`src/index.css` `:root`)

| Token | Value | Use |
|---|---|---|
| `--void` | `#0a0a0c` | page background, app theme colour |
| `--white` | `#fff` | text of light |
| `--blue` | `#a9c7e8` | the Pet's resting light, focus ring |
| `--amber` | `#f2c27a` | a warm accent (the Partner is now rose, `#f59ab4`, so it never reads as the Pet's own amber) |
| `--sheet` | `#141418` | rare solid surface |
| `--sheet-stroke` | `rgba(255,255,255,.12)` | its edge |

Text uses white at set opacities: 100% current and primary, 82% secondary, 60% menu at rest, 50% ghost and credit,
38% the quiet About link.

### The Pet's own light (chosen by the player, `PET_COLORS` in `src/ui/Ui.tsx`)

Moon `#bdcccc` · Sky `#8fb4ff` · Mint `#7fe0d0` · Lilac `#b9a3ff` · Rose `#e699a6`

### The Pet's emotional states (`PET_STATES` in `src/characters/states.ts`)

| State | Glow | Glow strength | Feel |
|---|---|---|---|
| neutral | `#a9c7e8` | 0.30 | resting breath |
| curious | `#d9b27a` | 0.50 | looks around more |
| connected | `#e0a96a` | 0.65 | slower, fuller breath |
| excited | `#f2a64d` | 0.90 | quick breath, quick blinks |
| agitated | `#ff4d5e` | 1.00 | fast breath, fixed gaze |
| uncertain | `#7b6fd6` | 0.40 | hesitant |
| withdrawn | `#7f93a8` | 0.12 | almost dark, slow |
| rejected | `#8aa0b8` | 0.18 | dim, still |

Affection is shown by light intensity: the closer and warmer the moment, the brighter the glow.

### Scene lights (`SCENE_LIGHT` in `src/narrative/graphContrib.ts`)

Each episode of the journey has its own light, used for its haze on the Graph and its meeting light.

| Episode | Colour | Glow |
|---|---|---|
| 1 | `#bcd6ff` | `#8fb4ff` |
| 2 | `#ffc46b` | `#ff9f2e` |
| 3 | `#6ff0c8` | `#2fd9a6` |
| 4 | `#9a8cff` | `#6b5cff` |
| 5 | `#7f9ee0` | `#4d6fc4` |
| 6 | `#b48cff` | `#8a55ff` |
| 7 | `#ffb48a` | `#ff8a52` |
| 8 | `#ffd86b` | `#ffb52e` |

Where the Pet and the Partner meet on the Graph: warm halo `#ffc98a`, core `#fff1d6`.

## 3. Glow (state of every control)

| Token | Value | State |
|---|---|---|
| `--glow-rest` | `0 0 10px rgba(200,220,255,.18)` | at rest |
| `--glow-on` | `0 0 12px rgba(225,238,255,.75), 0 0 30px rgba(170,200,255,.4)` | hover, current, primary |
| `--glow-press` | `0 0 10px rgba(255,255,255,.95), 0 0 40px rgba(190,215,255,.6)` | pressed |
| `--focus-glow` | `0 0 0 1px rgba(169,199,232,.35), 0 0 22px 6px rgba(169,199,232,.45)` | keyboard focus |

## 4. Typography

Typeface: Inter (fallback `system-ui, -apple-system, Segoe UI, Roboto, sans-serif`), antialiased.

| Role | Weight / size / line |
|---|---|
| Page title, narrative line | 400–500 · 24 / 32 |
| Lead text | 400 · 16 / 24 |
| Buttons, menu, brand | 500–600 · 14 / 20 |
| Names, small labels | 400 · 13–14 / 19–20 |
| Quiet link (About) | 500 · 12 / 20 |
| Graph node preview meta | 500 · 11 / 16 |

## 5. Space and layout

- Screen inset: `--inset: clamp(22px, 4.17vw, 60px)`.
- Touch targets: at least 44 × 44 px.
- One breakpoint at 640 px (phones): shorter labels ("About"), tighter menu, three Pets per row on About.
- The stage is fixed and full-screen; nothing scrolls; the page never zooms or bounces.

## 6. Motion (`src/index.css` `:root`)

| Token | Value |
|---|---|
| `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` |
| `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` |
| `--dur-press` | 140 ms |
| `--dur-fast` | 180 ms |
| `--dur-enter` | 220 ms (enter: up 8 px, scale 0.96 to 1) |
| `--dur-exit` | 140 ms |

Rules: animate transform and opacity only; transitions can be interrupted; press feedback scales to 0.97.
"Reduce motion" (in the app, or the system setting) stops decorative motion.

### Character motion (after Roberti, Turati & Actis-Grosso, 2024; `src/graph/journeyPath.ts`)

| Emotion | Movement |
|---|---|
| Joy | hops that grow |
| Fear | a sudden parabolic jump, a tremor, then a return |
| Neutral | a plain, steady translation |
| Sadness / rejection | a slow sink; the deep fall is the Rejection |

The Pet moves with these motions; the Partner stays steady. Where their levels meet, a light forms.

### Heartbeat (`src/engine/relational.ts`)

The camera breathes in and out with the Pet's heart in every scene; it is the only zoom pulse.

| Token | Value |
|---|---|
| Rest | 50 bpm, a small pulse (`CAMERA_PULSE` 0.022) |
| Nearness | the Pet within 780 px of another light starts to quicken it; at 300 px it races (up to ~113 bpm) |
| Near pulse | up to +0.045 zoom per beat (`NEAR_PULSE`) |
| Anxiety | scenes add up to +0.055 per beat and a 7% lean in |

Reduce motion keeps the camera still.

### Camera and depth (`src/engine/framing.ts`)

The camera is an actor. As two lights come close the shot tightens (up to +22%) and centres between them; apart, it
stays wide. It never shows more than the wide shot. Reduce motion keeps it still.
The backdrop is a soft, low-detail wash of its own light (a shallow depth of field) and darkens away from the
characters, so the pair is the subject (`backdropLook.simple`, 0..1).

Directed shots (`setShot`), as a calm app plays with the size of its character: at key beats the camera moves in so
the Pet fills about half the screen, then pulls back as the world opens. Shots ease slowly (a dolly, not a cut),
stay between 1× and 4.5×, and end when the scene ends.

| Scene | Shot |
|---|---|
| 03 Connection | the pair, 1.7×, while they are woven together |
| 05 Rejection | the Pet alone, 3×, in the dark |
| 06 Withdrawal | the Pet, 4.2×, pulling back to 1× as the light returns |
| 07 Real meeting | the pair, 1.9×, once their light answers (never while they are stroked) |

### Flow

Auto continue (on by default, in Settings): a finished scene waits 4 s, goes to the graph, the line is drawn
(about 5 s), and the next scene opens by itself. Touching, scrolling or a key on the graph stops it there.

## 7. Components

| Component | Look | Where |
|---|---|---|
| Button, primary | white word, `--glow-on`, a soft radial light behind it | `src/ui/Button.tsx` |
| Button, secondary | white 82% | |
| Button, ghost | white 50%, regular weight | |
| Menu | brand left; Graph; About the group as a quiet link | `Header` in `src/ui/Ui.tsx` |
| Current page in the menu | label, not a button, glowing | `.nav-here` |
| Gesture cue | a pale light that performs the gesture (a drag travels, a tap opens a ring, a hold swells, a stroke sweeps side to side), one word under it | `src/characters/GestureCue.tsx` |
| Hold progress | the light fills while you hold | scenes |
| Narrative line | one short sentence, in the low band just above "Back to graph", never over a character | `src/ui/Narrative.tsx` |
| About the group | each member as one of the six Pet drawings, a small credit line | `InfoPage` in `src/ui/Ui.tsx` |

## 8. Characters (`public/assets/characters/`)

- **Pet** (the player): eight original drawings, one per state (`pet-<state>.svg`). The player can draw its outline,
  name it (up to 18 characters) and choose its light.
- **Partner** (the new connection): a rose flower (`partner-rose-flower-*.svg`: default, glance, pulse, quiet), its own
  shape and colour, so it is never mistaken for the Pet or for the first person.
- **The Other** (rejection): `other-figure-*.svg`.

## 9. Gestures

Tap, keep tapping, hold, drag, flick, circle, stroke, swipe. They work the same with mouse, touch and pen.
Every cue is drawn where the gesture is done, by the character, and its one word (Tap, Hold, Drag...) sits right under
it: never at the bottom of the interface, and always above the narrative line.
Keyboard: Enter or Space acts, Escape pauses or closes, G Graph, N next, R again.

Speed and direction carry the feeling (research notes, 2026-12-13): slow, smooth gestures read as calm and tender;
fast, jerky ones as agitation; moving toward the other is approach. `slowness()` in `src/scenes/kit/gestures.ts`
weights a gesture by its speed (full up to 650 px/s, a quarter when rushed).

| Scene | Main gesture |
|---|---|
| Prologue | tap, drag |
| Curiosity | drag (gently; rushing makes the other wary); once met, **tap the other light** to say hello |
| Connection | tap, hold, drag; **bring two fingers together** (or a trackpad pinch) to hold the two lights, spread them to let go |
| Uncertainty | tap, flick; **frantic tapping makes the heart race** |
| Rejection | keep tapping, hold, drag |
| Withdrawal | hold, **a slow circle** (a hurried one gathers little light) |
| Real meeting | the new person arrives veiled: **swipe across them** to uncover their light (Arrow Up; it also lifts by itself); drag to meet, then **stroke slowly** back and forth (a still press does nothing, rushed rubbing little; keyboard: hold Space) |
| Shared moments | tap in rhythm, draw; **flick a lit bead** (a cue shows on the last one until the first fling) |
| Ending | drag (scrub); at the end, **tap the two lights** and they shine together |

## 10. The Graph

- Time runs left to right, feeling up (good) and down (bad).
- Each character is one line of simple light, brightest at its head and dimmer behind, like a shooting star.
- Two people, two lines: the first person's line (violet) ends at the rejection and drifts away; the new partner's
  line (rose) starts on its own after the Withdrawal. Nothing joins them. On a new connection the old line steps back
  to a faint memory.
- A faint haze of each episode's light sits behind its part.
- The meetings are marked by lights.
- Dust: 90 faint points.
- Lines are thin, with a chromatic fringe (cool on one edge, warm on the other, `uFringe`), and the nodes are
  four-point stars (`GlowPoints` with `star`).
- A line that starts or ends on its own fades in or out gently (`uFadeIn`, `uFadeOut`), never cut off.

## 11. Sound

Only emotional sound: abstract beds and cues (warmth, tension, a heartbeat, breath, shimmer). The realistic recordings
of the library (city, crowd, restaurant, party, clocks, keyboard, chatter, notifications, water) are never played:
`EMOTIONAL` in `src/sound/library.ts` swaps each for a sound of the same feeling, or for silence.

The strong moments take the library's most fitting sounds: the first sight of the other light (*noticing*), their touch
(*heartbeat boom*), the pulse answered (*moon expanding*), the black hole (*time stopping*), the rejection
(*stepping back*), the jealousy (*someone else*), the first real meeting under *building up the courage*, the veil
lifted (*noticing*), the light answering (*lights turning on*), the end (*you were always glowing*).

## Optics

Everything is seen through a soft lens (`src/engine/optics/LensEffect.ts`, after Bloom): a slight blur, film grain
stronger in the dark, a chromatic split that grows toward the edges. Reduce motion stills the grain.

## 12. App and security

- **Icon**: the Pet's light on the void (`public/icons/`).
- **Install**: `public/manifest.webmanifest` (full screen, theme `#0a0a0c`).
- **Offline**: `public/sw.js`.
- **Security headers**: `public/_headers` (only the site's own files may load; no camera, microphone or location).
