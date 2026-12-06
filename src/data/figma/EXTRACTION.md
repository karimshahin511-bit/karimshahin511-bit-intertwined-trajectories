# Figma extraction index
Source: Figma file d8ONOIFeTe1Tnd2XbVTWbH (pages Foundations, Characters, Components, Journey, Scenes Desktop/Mobile, Graph World). Old checkpoints (73:2+) ignored.

## Data
- tokens.json  colours, spacing, radii, type, controls, Motion modes (Default / Reduced), Story config D2-D10 / T1-T13, state variables, dwell times.
- scenes.json  Landing, genesis 0a-0h, graph, nine scenes (steps, copy, timers, mechanics), Pause/Settings overlays, mobile notes, journey rows, flows. Normalised layout = x/1440, y/900.
- graph.json   Pet/Partner line cubic beziers (symbol space 450x3050), nodes, dust, region palette, heads, graph state after every scene.
- motion.json  transitions, easings, loops, step timers, emotion curve (9 anchors).

## Assets (public/assets)
characters/ (pet-* 8 states, pet-self-marker, partner-amber-blob-*, other-figure-*), components/ (touch ring, hint chevron, aura, ring, ghost gesture, tip/cue, trajectory-*, light-field/*), graph/ (regions, facets, lines, nodes, dust), backgrounds/ (video posters).

## QA reference screenshots
/tmp/claude-0/s/189494965801/scratchpad/reference/ (QA only, not for shipping).

## Ordering note
Prototype order: Landing > 0a-0h > Graph Intro > Encounter > Curiosity > Connection > Uncertainty > Rejection > Withdrawal > Real meeting > Shared moments > Ending (9b-9d Final Reveal) > About. Journey page lists Figma numbers 0-8 (Rejection=0 ... Ending=8) and its "Flow 1" is numeric; the clickable prototype follows the order above.

## Gaps (honest)
- Scene background VIDEOS are Figma video fills and not retrievable; only 1920x1080 poster PNGs.
- get_motion_context returned nothing: motion = prototype transitions only.
- Atmos/mote/shard per-step values summarised, not exhaustive; scene-2/3/4 character sizes and some positions are given as text.
- Mobile (390x844): structure and copy only, no layout transcription; no mobile screenshots.
- Final Reveal 9b-9d, About, Process, Relay frames: not transcribed beyond screenshot (9b) and node ids.
- Alt flow: order only.
- Graph labels are off by default; symbol has 7 node dots vs 9 scene hotspots.
- Mutual-drift Other figure art equals other-rejects-pet.
- D/T values come from hidden Settings text; all "default, not decided".
- Spring presets GENTLE/QUICK have no numeric parameters exposed.
