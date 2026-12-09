# QA report

Date: 2026-12-09. Scope: the refinement pass 3100b51..ddc1357 (Overthinking memories, scene 5's unanswered
convergence and social comparison, `kit/timeFlow`) on top of dadf369 (Graph World after every scene), plus
regressions anywhere in the flow. Review lens: the project's `impeccable` and `emil-design-eng` skills (hierarchy and
legibility first, no flashing, motion with a purpose, nothing vanishing under the finger).

Environment: Linux container, Chromium with SwiftShader (software GL). Frame rate is 0.4-2 fps depending on the scene
(scene 5 with the crowd and video is the slowest), so nothing here measures real-device performance.

## Results

| Area | Result |
| --- | --- |
| `npx tsc -b` | pass |
| `npm run lint` (oxlint) | pass, 0 warnings |
| `npx vitest run` | pass, 205 tests in 19 files (203 before; 2 added) |
| `npm run build` | pass (vite 8, 703 modules) |
| Sub-path deploy (`dist` served at `/it/` by `python3 -m http.server`) | pass: 50 requests, all 2xx, none outside `/it/`; `rejection.mp4` plays (readyState 4, currentTime advancing); no console errors |
| e2e, first full run (code at ddc1357) | 45 passed, 6 failed, 13 skipped (64 listed) |
| e2e, final full run (after all fixes) | 53 passed, 2 failed, 13 skipped (68 listed); `--last-failed`: 03 Connection mouse passes, 05 Rejection tug still fails (environment, see below) |
| Manual pass, 1440x900 and 390x844 | landing, genesis, customisation (name + colour), Graph World, scenes 2-6, Reflection, Yes -> scenes 7-9, No -> peaceful reveal: no console errors, no text overlapping controls, pet colour kept end to end |
| Reduced motion (scenes 4, 5) | pass: memories crossfade in place; convergence time factor stays exactly 1, no crowd |
| Pause / resume / Again | pass in scene 5: time and step frozen while paused, resume continues, Again restarts the convergence |
| Light continuity | relational light carried between scenes (e.g. accent 0.59 / shared 0.26 leaving Connection arrive in Overthinking; individual 0.14 leaving Darkness arrives in Withdrawal); no black frames after the black hole: scene 3 -> Graph World mean luma 38-42/255 throughout, Continue -> Overthinking shows only the designed curtain dissolve (one sample at 10/255) and is lit (32-42/255) from 1.5 s |
| Flashing | no luminance flash source above 3/s: memory fades >= 1.2 s (unit-tested), convergence signals at most 1 per 1.4 s, comparison pair fades over 1.2 s |
| Bundle (JS, gzip of all chunks) | 486.9 kB at dadf369 -> 492.5 kB (+5.6 kB): scene 4 chunk 5.5 -> 14.1 kB, scene 5 chunk 7.3 -> 12.6 kB raw; vendor chunks unchanged |
| Draw calls (WebGL draw* per frame, counted in the page) | scene 4: 28 -> 29 (one additive GlowLayer for the memories, 672 points); scene 5: 34-35 -> 38-40 (crowd instanced mesh, two LiveAuras, the comparison's figure + GlowLayer). Not excessive |

### e2e

Final full run (code at 8893405): 53 passed, 2 failed, 13 skipped (the 13 are retired pre-rebuild describes) out of 68.
Re-run with `--last-failed`: "03 Connection › mouse … click the Partner answers" passes (timing flake: the pulse
window is 2.2 s of wall clock and a click costs 1-2 frames at <1 fps; it also passed in an intermediate run; scene 3 is
untouched by this pass). "05 Rejection: the pull is continuous" still fails (see Remaining failures). First run: 45 passed,
6 failed, 13 skipped of 64.

Specs changed (none weakened; every behavioural check kept):

- `interaction-a` Rewind (both tests). Rewind restores the rest step's own clock, and the playhead stops wherever the hold or
  the jump ends, possibly just before rest hands over to `noticed` by its 4 s timer (no input involved). At ~1 fps one frame
  advances that clock by up to 1 s, so `noticed` can legitimately be on screen when the test reads. The tests now require
  stage `start` (rest or noticed: the approach is undone) as well as the line; the replay waits allow for frame-paced
  playback (<= 0.24 s of history per frame). The test was wrong about timing, not the app.
- `scenes-02-05` scene 5: the reach line now comes after the 6.5 s convergence (wait 8 s -> 20 s); the idle test is renamed for
  the 6.5 s route and additionally asserts that the reach line never played. New: convergence (beat-enter, time factor > 1,
  never answered, two unanswered signals, the recalled point goes out, shared light < 0.1), its reduced-motion variant (time
  factor exactly 1 at every sample), comparison (Right / Enter / Left / a drag on the Pet change nothing: tension, recoils,
  signals and the Pet's position; `comparison.p` reaches 1; Darkness follows).
- `narrative`: new Overthinking memories test (<= 5 visible over 16 samples, Right reaches fragments only after the seven
  disturbances, Enter dissipates one as an act with the same `tap` event, it returns, a pointer drag carries another off);
  Rejection asserts the beat order convergence < rejection < comparison < darkness. Withdrawal: the second hold is pressed
  only if the first one has not completed already; under software GL the first poll overshoots, the scene completes, the
  Reflection takes focus on Yes and a fresh Space press there rightly answers Yes (scene 7 opened, failing the test).

## Issues found and fixed

1. Rejection physics dead in dev (aa16994). The Pet, the other and their repulsion field were added with `world.add` inside
   `useMemo`. Under StrictMode the provider's simulated unmount empties the world and nothing re-registered them: the other
   never drifted (`otherX` stuck near 870, the reported symptom) and the Pet never moved to its step targets. Now `useBody` /
   `useField` like every other scene. (Production builds were not affected; see the remaining failure below.)
2. Overthinking: a memory's bright core behind the narrative copy (69f3de7). At 1440x900 the encounter fragment settled at
   (315, 577) behind "Silence. What does it mean?", local contrast about 1:1. The memory field now keeps fragments' centres
   95 px clear of the copy's rect (read from the DOM a few times a second) and slides drifting ones along its edge.
3. Overthinking on phones: fragments crowded the Pet (ab8dba6). The clear radius was measured in Figma px while portrait stages
   draw x offsets at half scale, so all five fragments sat inside the Pet's aura at 390x844. Distances are now measured as seen.
4. Rewind pill vanished under the finger and left the scene rewinding (ac23e0a). Holding the pill until the replay reached the
   start of the history ended the rewind (active false, depth 0), the pill unmounted, its pointerup never arrived and
   `rewindInput.held` kept 'btn': after release the scene kept re-entering the rewind every ~0.3 s of recorded time. Reproduced
   before the fix, gone after. The pill now stays while pressed and the release is also heard on window.
5. `__IT_B.comparison.p` never reached 1 (8187ccd, test hook only): it read the pair's progress, which drops to 0 in the frame
   the step becomes `dark`.

## Remaining failures and limitations

- `interaction-b` "05 Rejection: the pull is continuous": fails in this container only. Scene 5 renders at ~0.4-0.8 fps here
  and Playwright needs about one frame per pointer move (a single move measured 7.5 s), while the convergence is 6.5 s of wall
  clock and `acting` holds a drag for at most 6 s, so the drag cannot be completed inside the beats. A probe against the
  production build shows the mechanic working (tension 0.24 at the light pull, the other drifting 870 -> 927 px while
  dragged). Before this pass, `start` waited indefinitely while the Pet was dragged; the fixed-length convergence is the
  intended new behaviour, so the spec was left unchanged. Needs a run on a machine with GPU.
- Not tested on a real phone or a real GPU: frame-rate, video decoding and touch latency are unverified; software GL numbers
  above are only relative.
- Observation, not changed: during the convergence the crowd's streaks pass across the narrative line for a few seconds
  (alpha 0.45); legible, but worth a look on a real screen.
