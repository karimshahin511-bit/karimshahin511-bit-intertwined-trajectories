# Continue this project in another Claude account

Everything needed to continue is in this repository. Nothing depends on the original Claude session.

## What the new account needs

1. **Access to this GitHub repository**
   (`karimshahin511-bit/karimshahin511-bit-intertwined-trajectories`). Either connect the same GitHub account in the
   new Claude account (claude.ai → Settings → Connectors / Claude Code → GitHub), or add the new account's GitHub
   user as a collaborator on the repository.
2. **Claude Code** (web at claude.ai/code, the desktop app or the CLI) with this repository selected.
3. **Optional: the Figma connector** (claude.ai → Settings → Connectors → Figma) with read access to file
   `d8ONOIFeTe1Tnd2XbVTWbH`. It is only needed to re-check the storyboard; all extracted data is already in the repo.
4. **Network:** if the cloud environment limits hosts, allow `www.figma.com` for Figma asset downloads. npm works by
   default.

## Where things are

| What | Where |
|---|---|
| The full brief (narrative, rules, file ownership) | `docs/BRIEF-final.md` |
| Status, history and resume steps | `PROGRESS.md` (read the last section first) |
| Handwritten storyboard sketches | `reference/storyboard-sketches.pdf` |
| Digital Figma storyboard, 57 frames as PNG | `reference/storyboard-frames/` (contact sheets `_contact-sheet-*.png`) |
| Storyboard as data | `src/data/figma/storyboard.json`, `src/narrative/storyboard.ts` |
| Scene ↔ asset manifest (components, video nodes, paths) | `docs/scene-asset-manifest.md` |
| Original trajectory vectors | `src/data/figma/trajectories.json` |
| Research Atlas (Roberti et al. pp. 15-20 etc.) | `reference/research-atlas.pdf` |
| Research → code mapping | `docs/research-traceability.md` |
| GlowLab prototype (technique source, not shipped) | `reference/glowlab-prototype.html` |
| Design skills used | `.claude/skills/impeccable`, `.claude/skills/emil-*` (load automatically in Claude Code) |
| Restore point before the final round | branch `checkpoint/pre-final` |
| Unmerged narrative work | branch `wip/narrative` |

## Paste this prompt into the new Claude Code session

```
You are continuing "Intertwined Trajectories", a standalone Three.js (Vite + React Three Fiber) narrative website.
Do not restart or redesign. Act as Lead Interaction Designer, Creative Technologist, Computational Motion Engineer
and Software Architect; you own architecture, integration and final validation.

1. Read, in this order: docs/CONTINUE.md, PROGRESS.md (last section "Final integration — status"),
   docs/BRIEF-final.md, docs/scene-asset-manifest.md, docs/research-traceability.md, README.md.
   Look at reference/storyboard-frames/_contact-sheet-1.png and _contact-sheet-2.png and
   reference/storyboard-sketches.pdf.
2. Load the skills impeccable and emil-design-eng from .claude/skills.
3. Merge the branch wip/narrative into main (it holds the storyboard flow, crowd discovery, Following, black hole,
   Overthinking, Darkness/Withdrawal holds, Graph World roadmap, Yes/No endings and e2e). Resolve conflicts in
   favour of main's contracts: src/engine/relational.ts, src/motion/affect/*, src/narrative/storyboard.ts,
   src/narrative/assets.ts, src/engine/optics/*. Then run: npx tsc -b, npm run lint, npm test.
4. Run the end-to-end tests: kill any process on port 4173, then npm run test:e2e (Playwright; it builds and serves
   the site itself). In a cloud container without a GPU, rendering is software (about 2.5 fps), so a full run takes
   30+ minutes and timers run ~8x slower. Use the ?test debug hooks (window.__IT_DEBUG, window.__IT_GO,
   window.__IT_B) to jump to steps and observe state. Fix defects in the code; never weaken assertions to hide bugs.
5. UX & Runtime QA (use a subagent if you want): walk the whole journey at 1440x900 and 390x844 with screenshots.
   Cover: the prologue flight and shaping, the crowd (hold to slow, find the distinct entity, tap its light),
   Curiosity, Following (catch-up after about 5-6 s), Connection, the black hole, Overthinking, Rejection
   (fracture), Darkness, Withdrawal hold (own light returns, not the shared colour), Graph World (locked / available
   / completed, progressive reveal, replay), the "Open to a new connection?" choice with BOTH Yes (partner scenes
   7-9) and No (peaceful ending), reduced motion, pause / resume / restart, loading and performance, zero console
   errors. Check every interaction has a signifier on its target, immediate feedback, progress for holds and a
   clear completion.
6. Compare each scene with its storyboard frame in reference/storyboard-frames. Schematic lines, gradients and
   simplified backgrounds in the storyboard describe motion, optics and transitions: never draw them as
   decoration. Use the original character components (pet-*.svg) and the original irregular trajectories.
7. Background videos: the Figma tools cannot download them (only posters). If the owner has added mp4 files under
   public/assets/backgrounds/, list their ids in VIDEOS_PRESENT in src/narrative/assets.ts and check playback.
   Never substitute an approximation.
8. Write docs/QA-report.md separating tests actually executed (with counts and results) from behaviour not
   verified. Run npm run build and check dist/ under a sub-path (python3 -m http.server in a parent folder).
9. Commit in small steps with clear messages and push to main. Do not publish externally (no Claude Artifact,
   no hosting) without the owner's permission. Keep PROGRESS.md's last section up to date so another session can
   resume.

Owner preferences: minimal on-screen text; the experience communicates through behaviour, geometry, movement,
light, interaction and sound hooks; tap / hold / drag only; preserve the original Figma identity and irregular
trajectories; scientific mappings are design hypotheses, never claimed effects; report honestly what was and
was not verified.
```

## Open decisions for the owner

- **The "No" choice.** Storyboard frame 57 assumes No loops back to S01; the written brief says No is a peaceful
  ending. The implementation follows the brief.
- **Curiosity and Connection characters.** The storyboard draws the neutral Pet there; the brief asks for the Shy and
  Happy components. The implementation follows the brief.
- **Background videos.** Export the nine videos from Figma page "07 Bacground pages" (node ids in
  `docs/scene-asset-manifest.md`) into `public/assets/backgrounds/`.
