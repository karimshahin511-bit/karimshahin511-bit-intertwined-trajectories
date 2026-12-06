# Progress — Intertwined Trajectories (Three.js / R3F)

Internal handoff notes for continuing the build. Not part of the app UI.

## Done (committed)
1. Figma extraction → `src/data/figma/*.json`, `public/assets/**` (original assets only).
2. Core engine → R3F canvas, custom physics (`src/physics`), GLSL shaders (`src/shaders`), characters, Graph World, Landing + Genesis 0a–0h, Pause/Settings overlays.
3. Faithful scenes 1–9 + Final Reveal (`src/scenes/NN-*`).
4. Shared fixes: single scene mount, StrictMode-safe `useBody`/`useField`, shared `src/scenes/kit/`, code splitting, `__IT_DEBUG.stage` (stage variant) / `.view` (layout).

## Last e2e result (commit 589a4e7): 16 passed, 5 failed (11.5 min)
Each failure: the scene stays on its opening narration — the input never advanced the step
(likely regression from the shared-kit / lazy-scene / wall-clock changes; unverified vs 3d5f7b3).
- scenes-02-05:66  02 Curiosity keyboard — expected "Closer. Violet light…", stuck on "Something draws the Pet closer."
- scenes-02-05:115 03 Connection mouse — expected "They touch", stuck on "Two lights on the same loop…"
- scenes-02-05:164 04 Uncertainty decay — expected "Every guess pulls tighter", stuck on "Silence. What does it mean?"
- scenes-02-05:195 05 Rejection keyboard+idle — expected "The closer you reach", stuck on "Someone you hoped for."
- scenes-06-10:123 08 Shared moments rhythm — expected "Moments, adding up.", stuck on "They call, softly."
Detail: scene 08 narration alternated "In time. Neither leads." / "They call, softly." — step flow cycles instead of advancing.
First QA action: run these 5 on 3d5f7b3 to confirm regression, then fix.

## Next (in order)
5. Motion pass — skills `.claude/skills/emil-*` (animate, choreograph, gestures) + impeccable:
   organic breathing, gaze, squash/stretch, autonomous characters (`src/motion`, `src/characters`).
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
