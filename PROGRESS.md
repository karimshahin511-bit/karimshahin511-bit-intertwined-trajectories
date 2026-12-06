# Progress — Intertwined Trajectories (Three.js / R3F)

Internal handoff notes for continuing the build. Not part of the app UI.

## Done (committed)
1. Figma extraction → `src/data/figma/*.json`, `public/assets/**` (original assets only).
2. Core engine → R3F canvas, custom physics (`src/physics`), GLSL shaders (`src/shaders`), characters, Graph World, Landing + Genesis 0a–0h, Pause/Settings overlays.
3. Faithful scenes 1–9 + Final Reveal (`src/scenes/NN-*`).
4. Shared fixes: single scene mount, StrictMode-safe `useBody`/`useField`, shared `src/scenes/kit/`, code splitting, `__IT_DEBUG.stage` (stage variant) / `.view` (layout).

## In progress
- Full e2e run (21 tests) on commit 589a4e7. Known: test 2 failed —
  `e2e/scenes-02-05.spec.ts` "02 Curiosity › keyboard: rushing makes them pull away". Log:
  scratchpad `e2e.log` (ephemeral).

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
