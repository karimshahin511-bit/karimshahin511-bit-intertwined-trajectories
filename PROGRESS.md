# Progress — Intertwined Trajectories (Three.js / R3F)

Internal handoff notes for continuing the build. Not part of the app UI.

## Done (committed)
1. Figma extraction → `src/data/figma/*.json`, `public/assets/**` (original assets only).
2. Core engine → R3F canvas, custom physics (`src/physics`), GLSL shaders (`src/shaders`), characters, Graph World, Landing + Genesis 0a–0h, Pause/Settings overlays.
3. Faithful scenes 1–9 + Final Reveal (`src/scenes/NN-*`).
4. Shared fixes: single scene mount, StrictMode-safe `useBody`/`useField`, shared `src/scenes/kit/`, code splitting, `__IT_DEBUG.stage` (stage variant) / `.view` (layout).

## Last e2e result (after the motion pass): 21 passed, 0 failed (9.3 min, software GL); unit: 66 passed (4 files)
(previous: step-regression fix, also 21/21)
Root cause (regression from 589a4e7, confirmed: 4 of the 5 passed on 3d5f7b3): scenes became lazy chunks behind
Suspense, so on a slow machine the scene mounted ~1-4 s after the store switched to it and the first inputs
(sent 2.5 s after `data-scene`) hit a scene whose `useIntents` was not subscribed yet. Fix: the dissolve now waits
for the SceneHost + scene chunks (`loadScene`) behind the veil, the chunks are preloaded from the landing screen
(`preloadScenes`), and loaded components render without `lazy()` (`readyScene`, `readySceneHost`), so no Suspense gap.
Scene 08 (also failing on 3d5f7b3): in-time answers are judged on the input event timestamp (`t` on gesture/key
events) instead of the late frame that processed it; the test now waits for the "They call" line to be replaced by
the echo before answering the next call (it used to click the same call twice).

## Motion pass (done) — Emil Kowalski skills + impeccable animate
Shared layers only; scenes untouched (they call the same `Pet` / `Partner` / `OtherFigure` / `RopeTrail` / `Aura` props).
- `src/motion/spring.ts` closed-form damped springs (any dt, retarget keeps velocity, `impulse`), `springFromDuration(duration, bounce)`.
- `noise.ts` seeded simplex 2D/3D, fbm, divergence-free curl; `rng.ts` mulberry32; `easing.ts` named beziers from motion.json +
  Emil curves (`ease('easeOut')`, `cssEase`) and spring presets (quick/gentle/organic/sink); `secondary.ts` FollowThrough, OverlapChain, DragLag.
- `signatures.ts` per-state motion data; `character.ts` `CharacterMotion` composes breath (asymmetric, phase-synced), noise idle, hop,
  jitter, gaze (saccade + pursuit + head lean), blink (singles/doubles), volume-preserving squash/stretch, impact settle,
  anticipation + release on state change. `CharacterSprite` just feeds it a frame and applies the pose (nested R(a)S(a)R(-a) groups).
- `autonomy.ts` idle wander (curl noise + home spring + roam wall), notice, approach/retreat by `Signature.social`; yields to any
  pointer/key input in ~70 ms; visual offset only (body positions and scene logic unchanged); off under reduced motion/pause/drive.
- `registry.ts` stage registry (gaze targets, breath sync, aura-owner lookup). Auras (`Aura`, `LiveAura`, `RefAura`) breathe with the nearest character.
  `RopeTrail` tips lag through per-point underdamped springs (follow-through).
- DOM: tokens in `index.css` (`--ease-out`, durations), press scale, hover gated to fine pointers, overlays enter 220 ms / exit 140 ms
  (opacity + transform, `@starting-style`, inert while closing), narrative line rises in; reduced motion drops the translation, keeps opacity.
- Tests: `src/motion/motion.test.ts` (springs, noise, easing, blink, breath, squash volume, autonomy determinism/yield/bounds).

## Next (in order)
6. Interaction pass — impeccable + emil-gestures: continuous physics, reactive optical
   fields, reversible exploration, a distinct activity per scene; Proximity, Similarity,
   Common Region, Fitts, Hick, Doherty (<400 ms feedback), aesthetic-usability.
7. QA — rerun `npm run build && npm test && npm run test:e2e` from a clean build
   (kill stale `vite preview` on :4173 first: Playwright reuses it), fix failures.

## Rules
- Only immersive experience + Graph World + essential controls. No team/process/research/docs/debug UI.
- Preserve original visual identity and Figma assets; no new art.
- `ibel/motion-design` unreachable → Emil Kowalski skills used instead.

## Run
npm install · npm run dev · npm run build · npm test · npm run test:e2e
Preview (private): https://claude.ai/artifact/LVNMBUDrDYbdSrPcQBTwbf
