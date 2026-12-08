# Scene contract

Each scene lives in `src/scenes/<NN-name>/index.tsx` and default-exports a `SceneModule`
(`types.ts`): `{ id, title, figmaScene, minDwellMs, Component }`. Register it in `index.ts`
(`SCENE_LOADERS`; each scene is a lazy chunk, `minDwellMs` is read from `SCENE_META`).

## Coordinates
World units are Figma px (1440x900 frame). Origin is the frame centre, y up. Convert with
`figmaToWorld(x, y)` from `src/engine`. The ortho camera zoom equals the stage scale, so never
scale by the viewport yourself.

## What the host gives you
`SceneHost` renders `Component` inside the R3F canvas, wrapped in `<PhysicsProvider>` (keyed by scene id and
"again" epoch, so state resets cleanly) and a `<LightField mode="poster">`.

## API: `useScene(id)`
- `stage` / `setStage(v)`: `start | acting | consequence | settled` (store, undoable).
- `complete()`: the scene has settled. Marks the graph node complete and reveals Continue once
  `minDwellMs` has elapsed. Continue auto-advances after 12 s idle.
- `narrate(text | null)`: one line in the aria-live narrative region.
- `paused`, `reducedMotion`: respect both (freeze motion, skip long easing).
- `field`: `fieldState` `{energy, emotion, dim}` that drives the optical field.

## Building blocks
- Physics: `usePhysics()` for bodies, springs, fields, ropes (`src/physics`, fixed 1/120 s step).
- Characters: `Pet`, `Partner`, `OtherFigure`, `GestureCue` (tap / hold / drag signifier, with caption), `HoldProgress`, `SelfMarker`, `Aura` (`TouchRing` / `HintChevron` are no longer used by scenes)
  from `src/characters`. `useDraggableBody` gives grab/drag/fling; `RopeTrail` draws a verlet trail.
- Input: `subscribeGesture` (pointer in Figma px) and `subscribeKeys` from `src/engine/input`.
  Enter/Space on a focused button is ignored. Every scene needs a keyboard path.
- Motion hooks: `useBreath`, `useGaze`, `useSquash`.
- Placeholders: `makeScene` (item list) and `usePlaceholderFlow` (timed start to settled flow).

## Reference implementation
`02-curiosity/index.tsx` uses physics, drag, the field, a rope trail and the narrative beats. Copy its structure.

## Rules
Scenes never touch the DOM; chrome is in `src/ui`. Do not add controls beyond the essential set.
Add `data-testid`s for any new DOM. Dispose textures and geometries you create.

## Shared kit (`src/scenes/kit`)
Step machine (`useStepMachine`, motion.json timers, wall-clock), `useIntents` (mouse/touch/keyboard),
`useStageSync`, `useHintDelay`, `useStageClock`, `LiveAura`/`RefAura`, `GlowDot`, `Rect`, math helpers, and
`useBody`/`useField` (StrictMode-safe physics registration, from `src/physics`).

## Interaction layer (shared, additive)
Everything below is on by default inside `<PhysicsProvider>`; no scene needs to opt in.
- **Proximity** (`world.proximity`): the pointer is a gentle magnetic field. Bodies within ~200 px are drawn toward it
  (peak 260 px/s^2, zero at the range and at the pointer; `strength < 0` repels, `body.magnet = 0` opts a body out; off under
  reduced motion). A grabbed body is exempt.
- **Soft collisions** (`world.collisions`): bodies closer than `0.5 * (ra + rb)` are eased apart by a damped contact spring,
  never snapped (`body.collide = false` opts out).
- **Rewind** (`src/physics/rewind.ts`): every scene records ~14 s of history (20 Hz ring buffer: bodies, field state, stage,
  step machine). Hold Z, hold two fingers, or press the Rewind pill (appears after the first input; tap = jump back ~3 s,
  hold = scrub) to replay it backwards; letting go resumes from that moment and discards the rewound future.
  `useStepMachine` registers itself. For scene-local refs use `useRewindState(key, capture, restore)` (plain data in, plain
  data out). While `world.rewinding` is true (or `useIsRewinding()()`), freeze your own frame logic; `useIntents` is muted
  automatically. `rewindInput.held` / `rewindInput.jump` are the raw inputs; `useRewind` is the DOM-facing store.
- **Direct manipulation**: `useGrab(world, body, opts)` replaces `useDraggableBody` (1:1 drag, fling, hit area >= 44 CSS px
  and 80 % of the body radius, cursor `grab`, a ripple in the light on press) and returns eased `hover` / `press` refs for
  `<GrabHalo body grab />`. `grabRadius(bodyRadius, extra)` is the shared hit radius.
- **Reactive optical field** (`src/engine/field.ts`): `fieldState.mood` (`neutral | curious | connected | wary | tense | calm |
  withdrawn | warm`) picks the optics (lens bend toward/away from characters, swirl, chromatic split, tint, glow gain);
  `fieldState.tension` (0..1) makes the whole field shiver; `fieldRipple(x, y, strength)` is a ring of light + lens ripple
  (fired automatically on every press); `fieldPush(x, y, vx, vy, amp)` sculpts the light (automatic while dragging, gain
  `fieldState.sculpt`); `dentEnergy()` reads how bent it is. Characters bend, shear and split the light by their position and
  velocity; the pointer adds a soft glow and chromatic split with speed. All Figma px.
- **Intents** (`useIntents(fn, enabled, { holdDragPx, swipeFrom })`): `holdDragPx = Infinity` lets a held press drag without
  becoming a swipe (weaving, stroking); `swipeFrom(x, y)` can veto pointer swipes that start on a draggable thing.
- **Pointer bus** (`src/engine/input.ts`): `subscribeWheel`, `subscribePinch`, `subscribeTouches`, `input.touches`.
- **Controls** (`src/ui`): bottom-left dock = navigation (ghost "Back to graph") + the Rewind pill; top-right = Pause;
  bottom-right = end of scene (primary Continue, ghost Again). One primary at a time.

## Genesis (00-genesis) after the GlowLab merge
Steps (ids in `GENESIS_STEPS`, `src/data/journey.ts`): `0a` touch to wake, `0b`, `0c` draw the thread, `0d` GlowLab flight
(planet, ribbon comet, stars, moon; press / Enter jumps to the moon, a second press hands over), `shape` (elastic Pet
contour), `look`, `zoom` (scroll to zoom out), `crowd` (hold / Space slows time), `time` (each press is one day, told by light), then the graph. No name input, no calendar.
- `flight.tsx` ports GlowLab `scene()` onto the shared ribbon / GlowPoints / flare shaders; camera and path come from
  `src/motion/path.ts` (pre-integrated critically damped springs, deterministic).
- `shape.tsx` edits a `Contour` (`src/motion/contour.ts`): pointer, touch, keyboard (Tab / Space cycles 8 anchors, arrows
  nudge, Enter or Done confirms). The result is `store.petShape` (null = round Pet) and every later Pet, and the Pet head in
  Graph World, uses it.
- `story.tsx` (look, zoom, crowd) + `crowd.tsx` (instanced capsule figures, `src/motion/crowd.ts`).
- Reveal step 0 runs `SoulFlight` (`src/motion/flight.ts`): two trajectories, parallel -> approach -> phase-locked; holding the
  pointer leans in. Debug: `__IT_B.reveal.flight`.
