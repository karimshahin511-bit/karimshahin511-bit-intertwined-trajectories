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

## Interaction pass (done) + final QA (done)
- Interaction A (Graph World manipulation, rewind, reactive optical field, scenes 1-4) and B (genesis, scenes 5-10) merged and
  integrated; see `src/scenes/README.md` ("Interaction layer") for the shared APIs.
- Integration fixes: B's driven bodies opt out of the pointer magnet / soft collisions (`magnet: 0`, `collide: false`);
  every B scene freezes its frame logic while `world.rewinding` and puts its local state into the rewind history
  (`useRewindRef` / `useRewindState` in the kit; `useStageClock` is rewind-aware). Genesis and the Reveal run outside a
  `PhysicsProvider` (no bodies, no rewind), and the Reveal is a separate world from Graph World, so its `graphView` writes
  never meet Graph World's pan / zoom / drift-back (GraphScreen is unmounted; it resets `graphNav` on mount).
- Shared light effects (`GlowLayer`, `Thread`, `Ripples`, `segDist`) live in `src/scenes/kit/fx.tsx`; `dbgB` is in `src/debug.ts`
  (only active with `?test` or in dev, like `__IT_DEBUG`).
- Scope audit: the visible app is Landing, Genesis, Graph World, the nine scenes, the Reveal and essential controls
  (Pause, Back to graph, Rewind, Continue / Again, Settings, Skip intro, Experience / Graph switch). No About / Process /
  team / research / docs / debug UI or links.
- UX audit: pause overlay is one primary (Resume) + one secondary (Settings) with the leave actions grouped as quiet ghost
  buttons; the current page in the header is a label, not a dead button; Graph World pans with the arrow keys; Reveal
  accepts pinch; every target >= 44 px at 1440x900 and 390x844 (checked in the sweep).

## QA results (final)
- `npm run build` ok, `npm run lint` 0 warnings, `npm test` 83 passed (6 files).
- e2e: final full run NOT confirmed — the QA agent stopped (usage limit) before reporting it. Rerun `npm run test:e2e` first.
- Console sweep (Landing -> genesis -> graph -> scenes 1-9 -> reveal -> pause, 1440x900 and 390x844): 0 errors, 0 page errors.
  Only warnings: `THREE.Clock` deprecation (three / r3f internals) and SwiftShader "GPU stall due to ReadPixels".
- Flakes fixed: scene 8 in-time window now widens by the device's own frame lag; scenes 2-5 e2e waits for the dissolve to end
  before its first input (the scene is remounted behind the veil on a slow machine).

## GlowLab merge (Motion & Physics pass)
- Journey: Landing -> Genesis (0a-0d GlowLab flight) -> shape -> look -> zoom -> crowd -> Graph World -> scenes 1-9 -> Reveal (soul flight in step 0).
- New pure modules with unit tests (129 total): `src/motion/contour.ts` (N=56 constrained elastic contour), `sync.ts` (Kuramoto),
  `path.ts` (deterministic flight path + spring cameras), `crowd.ts`, `flight.ts` (SoulFlight).
- Contour limits (`CONTOUR_LIMITS`): area +-3%, edge stretch 0.96..1.5, turning <= 0.5 rad/vertex, radius 0.5..1.9, solidity >= 0.9,
  eyes keep an 0.08 margin inside; moves are bisected until legal, release springs back to the legal rest shape.
- GlowLab -> Three.js mapping: canvas ribbon -> `RibbonGeometry` (per-vertex width), glow sprites -> `GlowPoints` / `FlareMaterial`,
  planet / moon gradients -> `RampOrbMaterial`, crowd -> `CrowdMaterial` (instanced), bloom swell -> `postFx.bloom`, field colour -> LightField `ink` / `lightCol`.
- CharacterMotion: Kuramoto breath / pulse / eye phases (coupling rises with proximity and connection state), squint, sigh, shear, area-preserving proximity deformation.
- Reduced motion: flight is two held frames and a cut, no elastic overshoot; shape contour does not spring.
- e2e: new `e2e/glowlab.spec.ts`; smoke genesis ends at 0d + Skip intro; scenes-06-10 checks the soul flight.
- e2e result: 48 tests, 45 passed in the full run; the 3 failures (glowlab timeout, stale interaction-b genesis expectation, reveal flight slow under SwiftShader) were fixed and re-run green individually.

## Art & interaction direction pass
- One material language: the contour Pet is rebuilt from the original pet-neutral.svg layers as a function of the true distance to the
  outline (`aD` attribute, `src/characters/contourRender.ts`, `src/shaders/ContourMaterial.ts`): halo disc, soft shade, glass radial,
  highlight wash, hairline rim with black outer stroke, two sheen arcs; constant rim thickness at any shape; pill eyes everywhere
  (never dots), glow like the SVG drop shadow. Profiled against the sprite in the same scene (radial colour sampling) to within a few levels.
- Worlds share one atmosphere (`src/engine/Atmosphere.tsx`): the indigo void + wake light of the flight and drifting dust motes in
  landing, Graph World, reveal (dust also over scene posters); the field eases from the genesis' last values (`atmosphereCarry`).
  Graph lines carry the same halo as the flight ribbon; one Post profile (Host).
- Crowd fix: the quad basis is mirrored (det -1) so the instanced quads were back-face culled and nothing drew; now DoubleSide.
  32 walkers, first generation spread over the whole flow, bodies drawn 1.7x on portrait, zoom-out limited on portrait. Hold (pointer,
  touch, Space) eases time to 0.07, the camera leans in (ZlT = ln .24 + .16 (1 - ts)), the Pet squints, the strangers' glow resolves
  into glass figures with eyes; release springs back; auto-advance after one hold or 11 s.
- New step `time` (after crowd): each press / tap is one day. The light field cycles warm -> cool (`timeFx`), the crowd streams faster each
  day (1 + .75 d), the Pet orbits and leaves an accumulating faint trail, day length decays x .88; after 4 days (or by itself after
  4.5 s idle) it accelerates into a blur of cycles and fades into 0e. One hint: "Tap to let time pass". No calendar / days pages.
- Copy: only the original Figma lines remain (0a-0h narrative, "Touch to wake", "Drag down") plus "Really lonely." and the time hint.
  Removed: "Shape it", "A point where it can shape itself.", "It seems kind of lonely.", "Scroll to zoom out", "Look around", "Hold to slow time".
  Shape / look / zoom / crowd teach with the Figma ghost-gesture assets (`src/ui/Ghost.tsx`: drag, tap, hold; pinch pair on touch).
- Sequencing: the store ignores an advance within 450 ms of a step starting; the flight accepts its first jump only after 2.5 s,
  a hand-over only >= 1.2 s after the moon, and presses closer than 0.7 s are ignored; the shape step does not confirm in its first 0.7 s.
  Auto-advance for the non-interacting player: 0a 7 s, 0c 10 s, shape ~8 s idle, look 11 s, zoom ~13 s, crowd 11 s + hold, time ~11 s.
- Genesis -> graph used a stale step index for the "smooth" (no veil) transition; fixed to the last step.
- Test hooks: `window.__IT_GO.genesis(id) / reveal() / scene(n)` (only with ?test).

## Known issues
- Scene 8 poster shows small pure-black blocks in the top corners under SwiftShader (software GL) only; present since the
  motion pass (d17d364), not caused by anisotropy, mipmaps, Bloom or Vignette. Not investigated further; real GPUs untested.
- Pause / Back to graph pills: the in-scene "Back to graph" is a quiet ghost button (secondary actions are ghost, the Rewind
  pill is outlined).

## Rules
- Only immersive experience + Graph World + essential controls. No team/process/research/docs/debug UI.
- Preserve original visual identity and Figma assets; no new art.
- `ibel/motion-design` unreachable → Emil Kowalski skills used instead.

## Run
npm install · npm run dev · npm run build · npm run lint · npm test · npm run test:e2e
e2e: kill any stale `vite preview` on :4173 first (Playwright reuses it); the suite builds and serves dist itself, takes ~27 min under
software GL, so run it in the background to a log (`nohup npm run test:e2e > e2e.log &`). Debug hooks (`__IT_DEBUG`, `__IT_B`) exist
only with `?test` in the URL or in dev. Console sweep helper: any Playwright script that visits `/?test`, presses Esc (skip intro),
then `n` repeatedly walks scenes 1-9 and the reveal.
Preview (private): https://claude.ai/artifact/LVNMBUDrDYbdSrPcQBTwbf

## Final integration — status (resume here)
- Brief: docs/BRIEF-final.md. Restore point before this work: branch `checkpoint/pre-final`.
- Merged on main: contracts (src/engine/relational.ts, src/motion/affect/types.ts, src/narrative/storyboard.ts),
  heartbeat camera in Host, affective motion (src/motion/affect), assets + storyboard mapping (src/narrative/assets.ts,
  src/data/figma/{storyboard,trajectories}.json, docs/scene-asset-manifest.md), optics (src/engine/optics, src/shaders,
  OpticsPass mounted in Host), portable build + README, docs/research-traceability.md.
- NOT yet merged: narrative & interaction rebuild on branch `wip/narrative` (storyboard flow, crowd discovery, follow,
  black hole, overthinking, darkness/withdrawal hold, Graph World roadmap, Yes/No endings, e2e). Next: merge it into
  main, run tsc/lint/unit, full e2e, then the UX & Runtime QA pass (desktop 1440x900 + mobile 390x844, both endings,
  reduced motion, pause/resume/restart), then docs/QA-report.md.
- Merged on main (2026-12-08): `wip/narrative` (clean merge; tsc, lint, 188 unit tests pass).
- Background videos: supplied by the owner via the GitHub release `video-originali`; nine re-encoded MP4s are in
  public/assets/backgrounds (6.6 MB total), listed in VIDEOS_PRESENT, mapping in docs/scene-asset-manifest.md section 2.
  SceneHost now renders BackgroundLayer (poster until first frame, video after; poster only with reduced motion).
  Verified in Chromium (software GL): scenes 2-9 request their mp4 (206) and play (readyState 4, currentTime advancing).
- Owner review pass (2026-12-08), all on main:
  - Pet: the original Figma form per emotional state (shape changes, not only colour); updated agitated art from Figma;
    export-only black body stroke removed from every character SVG.
  - Personalisation: name + light colour in the shape step (store petName / petColor); colour tints the own aura and the
    graph head; the name rides under the head on the graph and closes the peaceful ending.
  - Holds: HoldProgress ring (Darkness, Withdrawal, Connection along the shared orbit).
  - Connection: the two lights share one elliptical orbit, never closer than 290 px; threads only between them.
  - Black hole: shadow, Einstein-ring lensing, Doppler photon ring, light dragged in and swallowed; the Pet stands aside.
  - Uncertainty shorter (3 acts / 6 s, or 20 s by itself).
  - Lines: hard accent rings, aura ring line, loop outline and touch rings removed.
  - Gesture signifiers: GestureCue (tap / hold / drag acted out by a fingertip of light) + one-word caption, shown from
    the start of each interaction until the first input and again when idle.
  - Flow: after EVERY scene the story returns to Graph World and the Pet's line grows to the new node (Figma
    "Graph — After …" frames); lived stretches move with their emotion after Roberti, Turati & Actis-Grosso 2024
    (src/graph/affectLine.ts: joy = travelling wave, fear = parabolic jump, shake, return; neutral still).
  - Figma pages added: About the group, Process (header nav: Experience · Graph · About the group · Process).
- Next: the full e2e run on this code (many specs still expect scene-to-scene chaining: update them to the graph
  hand-over, never by weakening assertions), then UX QA, storyboard comparison, docs/QA-report.md, sub-path build check.
- Revised narrative beats (2026-12-09, narrative & interaction): scene 5 stays ONE scene / one graph node; its beats are now
  `convergence` -> `rejection` -> `comparison` -> `darkness` (storyboard.ts, light continuity unit-tested).
  - Unanswered convergence (step `start`, 6.5 s wall clock, auto-advances): Connection's point of convergence is recalled
    between the Pet and the other (shared colour + accent auras, two lights on the shared orbit, RelationalAura's shared light
    via `relational.shared` 0.3 -> 0). The Pet's own light pulses out to it at 1.4 s and 3.0 s (and when the player reaches:
    drag toward it, Right / Enter, tap ahead; 1.4 s cooldown); nothing answers. The genesis crowd streams past the waiting Pet,
    from the slowed time of the first encounter (ts 0.1, glass figures) to streaks and beyond (ts 3.4): the genesis time flow
    in reverse, extracted to `src/scenes/kit/timeFlow.ts` (genesis uses it with identical constants; unit test proves equality).
    Lights fade (field dim -> 0.38), the point goes out, then `acting` (still reaching) or `alt` (idle) as before.
    Reduced motion: no crowd, no acceleration (ts 1), still orbit; a calm crossfade and dim.
  - Social comparison (step `compare`, 5.5 s, after `consequence` 3 s, before `dark`): non-interactive; mounts
    `<SocialComparison progress corner petAt />` (progress 0 -> 1 linear over the step, 0 outside); field dim -> 0.6, FadeToDark
    -> 0.45; the Pet stays put, only its gaze turns to the corner. Keeps the consequence line (no new text).
  - Debug (?test): `__IT_B.convergence` { t, timeScale, answered: false, done, reached, signals, point, pet },
    `__IT_B.comparison` { p, done }; `rejection` / `darkness` unchanged. beat-enter events: convergence, rejection, comparison,
    darkness.
  - Not done: background video playback rate does not follow the time factor (BackgroundLayer has no rate input; optics owns it).
- QA pass (2026-12-09), report in docs/QA-report.md: tsc, lint, 205 unit tests, build and a sub-path deploy pass; e2e 53/55
  active pass (+1 on re-run). Fixed: Rejection bodies not re-registered under StrictMode (useBody/useField), memory fragments
  behind the narrative copy and crowding the Pet on phones, the Rewind pill vanishing under the finger and leaving the scene
  rewinding. Specs updated for the convergence / comparison beats and memories. Open: the scene 5 drag e2e cannot finish
  inside the wall-clock beats at software-GL frame rates; needs a GPU run, and a real-phone check.
