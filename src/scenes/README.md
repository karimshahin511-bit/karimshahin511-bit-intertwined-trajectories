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
- Characters: `Pet`, `Partner`, `OtherFigure`, `TouchRing`, `HintChevron`, `SelfMarker`, `Aura`
  from `src/characters`. `useDraggableBody` gives grab/drag/fling; `RopeTrail` draws a verlet trail.
- Input: `subscribeGesture` (pointer in Figma px) and `subscribeKeys` from `src/engine/input`.
  Enter/Space on a focused button is ignored. Every scene needs a keyboard path.
- Motion hooks: `useBreath`, `useGaze`, `useSquash`.
- Placeholders: `makeScene` (item list) and `usePlaceholderFlow` (timed start to settled flow).

## Reference implementation
`01-encounter/index.tsx` uses physics, drag, the field and a rope trail. Copy its structure.

## Rules
Scenes never touch the DOM; chrome is in `src/ui`. Do not add controls beyond the essential set.
Add `data-testid`s for any new DOM. Dispose textures and geometries you create.

## Shared kit (`src/scenes/kit`)
Step machine (`useStepMachine`, motion.json timers, wall-clock), `useIntents` (mouse/touch/keyboard),
`useStageSync`, `useHintDelay`, `useStageClock`, `LiveAura`/`RefAura`, `GlowDot`, `Rect`, math helpers, and
`useBody`/`useField` (StrictMode-safe physics registration, from `src/physics`).
