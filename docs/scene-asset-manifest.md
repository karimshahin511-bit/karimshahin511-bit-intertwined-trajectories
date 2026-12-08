# Scene to asset manifest

Source: Figma file d8ONOIFeTe1Tnd2XbVTWbH (read only). Digital storyboard page "Integrated Storyboard V1" (node 295:2, frame 295:3, 57 frames, plus "Open questions" 302:1837). Screenshots of every frame: `reference/storyboard-frames/NN-<name>.png` (cropped from row renders, 1 px per Figma px). Machine-readable twin: `src/data/figma/storyboard.json`. Code lookups: `src/narrative/assets.ts`.

Legend: MISSING = no original asset can be retrieved; a named slot is given, nothing is approximated.

## 1. Characters (page 02 Characters, component set "Pet", all `render=glass`)

| Beat role | PetComponent | Figma component (main node) | File |
|---|---|---|---|
| neutral Pet | `neutral` | state=neutral (3:2) | characters/pet-neutral.svg |
| Shy | `shy` | state=curious (3:21) | characters/pet-curious.svg |
| Happy cloud | `happy` | state=connected (3:44) | characters/pet-connected.svg |
| (unused by storyboard) | - | state=excited (3:67), state=uncertain (3:111, upright triangle) | pet-excited.svg, pet-uncertain.svg |
| Spiky / Overthinking (red star) | `spiky` | state=agitated (3:87) | characters/pet-agitated.svg |
| Sad triangle / Rejection | `sad-triangle` | state=rejected (3:131, inverted triangle) | characters/pet-rejected.svg |
| Hexagon / Withdrawal | `hexagon` | state=withdrawn (3:150) | characters/pet-withdrawn.svg |
| Other entity | - | no dedicated component. Storyboard: smaller neutral Pet + FX instance `Light / Other` (violet, layers Spill/Bounce/Bloom/Key/Core, e.g. 295:680). Rejection art: Other figure (3:248 other-rejects-pet present, 3:253 turning away; 3:258 gone has no exported file) | components/light-field/light-field-other-*.svg; characters/other-figure-*.svg |
| Partner | - | form=amber-blob default 3:170, quiet 3:188, pulse 3:206, glance 3:225 | characters/partner-amber-blob-*.svg |
| custom contour | `custom-contour` | runtime generated, no Figma file | - |

Verification: the exported SVG of 3:21 (7584 bytes of layers) matches `public/assets/characters/pet-curious.svg` structure; component description says the set was "rebuilt 1:1 from original file Nsa1qxKjnDEC7SUtP4Ye51 component set 5:381" (neutral 3:2, curious 3:13, connected 3:28, excited 4:2, agitated 3:39, uncertain 4:14, rejected 4:25, withdrawn 4:36 in that old file). The storyboard instances are named `Pet / neutral`, `Pet / agitated`, `Pet / rejected`, `Pet / withdrawn` (3:131 confirmed through get_design_context of 299:1687); no new character export was needed.

Findings that differ from the brief: (a) the storyboard draws the Shy and Happy moments with the NEUTRAL Pet (leaning / overlapping), not with curious or connected (open question F3: "No amber curious lean"); curious and connected exist as components and are mapped to `shy` / `happy` for the brief. (b) The other entity is a second, smaller neutral Pet inside a violet light, not a separate shape.

## 2. Original animated backgrounds (video fills)

Page "07 Bacground pages" (1:8): nine 1920x1080 rounded-rectangle nodes whose fill is a VIDEO. `download_assets` returns only two raw images per node (1920x1080 poster, identical byte for byte to the poster in the repo, and a 480x270 thumbnail); `get_design_context` returns an empty div; `get_motion_context` returns no motion; `export_video` refuses (node is not a top-level frame with a keyframe timeline). The video bytes are NOT retrievable with the available tools. No .mp4/.webm exists anywhere in the repo.

Node names are misleading; the mapping below was verified by md5 of the extracted poster against the repo posters.

| Beat(s) | Video fill node | Node name | Poster (in repo) | Target video file to export from Figma |
|---|---|---|---|---|
| crowd | 59:8733 | encounter | backgrounds/scene-1-encounter-video-poster.png | public/assets/backgrounds/encounter.mp4 |
| curiosity, following | 59:8732 | "connection" (holds the CURIOSITY video) | scene-2-curiosity-video-poster.png | public/assets/backgrounds/curiosity.mp4 |
| connection, blackhole | 59:8730 | "connection-rej" (holds the CONNECTION video, infinity) | scene-3-connection-video-poster.png | public/assets/backgrounds/connection.mp4 |
| overthinking | 59:8729 | unceartantity (Uncertainty) | scene-4-uncertainty-video-poster.png | public/assets/backgrounds/uncertainty.mp4 |
| rejection | 59:8735 | rejection (Shattered) | scene-5-rejection-video-poster.png | public/assets/backgrounds/rejection.mp4 |
| withdrawal | 59:8734 | withdrawn | scene-6-withdrawal-video-poster.png | public/assets/backgrounds/withdrawal.mp4 |
| partner-meeting | 59:8728 | real meeting | scene-7-real-meeting-video-poster.png | public/assets/backgrounds/real-meeting.mp4 |
| partner-moments | 59:8731 | shared moments | scene-8-shared-moments-video-poster.png | public/assets/backgrounds/shared-moments.mp4 |
| ending-positive | 59:8727 | "final connection" (holds the ENDING video) | scene-9-ending-video-poster.png | public/assets/backgrounds/ending.mp4 |
| prologue, darkness, reflection, ending-peaceful | none | no original background exists for these beats | MISSING | none (prologue: GlowLab procedural; darkness: fade to void; reflection: Graph World art; peaceful ending: reuse nothing without the user's decision) |

User action: in Figma select each node above, Export as the video (or save the fill video), name it as in the last column, drop it into `public/assets/backgrounds/`, then add its id (`encounter`, `curiosity`, ...) to `VIDEOS_PRESENT` in `src/narrative/assets.ts`. Until then `background(beat).video === null` and the poster is the fallback.

### Videos in the repo (2026-12-08)
The owner supplied the source MP4s through a GitHub release (`video-originali`, 10 files, 8 s, 1920x1080, 30 fps, no audio).
Each was matched to its node by frame-vs-poster similarity (SSIM over 4 frames) and checked by eye, then re-encoded for the
web (H.264 CRF 27, yuv420p, faststart, no audio; SSIM 0.985-0.998 against the source; 53 MB -> 6.6 MB in total).

| Target file | Source file | SSIM vs poster |
|---|---|---|
| encounter.mp4 | Animated.Background.002-2.mp4 | 0.99 |
| curiosity.mp4 | Animated.Background.003.mp4 | 0.82 |
| connection.mp4 | Animated.Background.005.mp4 | 0.92 |
| uncertainty.mp4 | Animated.Background.006.mp4 | 0.73 (by eye: same ring and planet arc) |
| rejection.mp4 | Animated.Background.001.mp4 | 0.82 |
| withdrawal.mp4 | Animated.Background.001-2.mp4 | 0.57 (by eye: same ring; the poster is an earlier frame) |
| real-meeting.mp4 | Animated.Background.007.mp4 | 0.92 |
| shared-moments.mp4 | Animated.Background.004.mp4 | 0.90 |
| ending.mp4 | Animated.Background.008.mp4 | 0.98 |

`Animated.Background.002.mp4` (a grey shattered field with a bright ring) matches none of the nine nodes and is not used.
Playback: `SceneHost` renders `BackgroundLayer` (poster until the first frame, then the video; poster only with reduced
motion). The crowd beat lives in the procedural genesis world, so `encounter.mp4` plays only if scene 1 is hosted directly.


## 3. Beat table

Sketch pages follow docs/BRIEF-final.md (p1 crowd to Pet alone and spiky Pet; p2 rejection and withdrawal; p3 hold to refind light and graph choice). Frame numbers refer to section 5.

| Beat | Sketch | Storyboard frames (nodes) | Pet file | Background | Trajectory ids | Motion profile (suggested) | Interaction | Transition out |
|---|---|---|---|---|---|---|---|---|
| prologue | n/a (GlowLab intro) | 1-6 genesis G0a-G0f (295:7 ... 295:531), existing frames | pet-neutral (small genesis Pet) + Light / Pet FX | MISSING (procedural) | sb-genesis-pet-line-presence | neutral | hold/draw (existing) | cut |
| crowd | p1 panel 1 | 7-14 (G0g 295:636, crowd slot 295:948 empty, G0h 295:953, S01 and S02 frames 296:381-296:551) | pet-neutral | encounter (59:8733) poster + video | graph-pet-line, graph-partner-line (pullback frame) | neutral | hold slows crowd; tap other's light | tap-zoom-into-light |
| curiosity | p1 panel 2 | 14-17 (296:551, 296:603, 296:683, 296:764) | pet-curious (shy) or pet-neutral as drawn | curiosity (59:8732) poster + video | sb-296-841 | curiosity | zoom in / zoom out to focus the ringed other (frame 17) | optical-dissolve |
| following | p1 panel 3 | 18-19 (296:847, 297:766) | pet-neutral | curiosity | sb-296-868, graph-partner-line, cmp-converge-* | curiosity | auto (follow) | catch-up |
| connection | p1 panel 4 | 20-25 (297:825 ... 297:1071) | pet-connected (happy) or pet-neutral as drawn | connection (59:8730) poster + video | sb-297-768, sb-297-827, cmp-braid-*, cmp-parallel-* | connection | tap/drag aligns phases (frames 23, 24) | lensing |
| blackhole | p1 panel 5 | 26-31 (298:1049 ... 298:1283) | pet-neutral (both) | connection to uncertainty | none (spiral is a rotation, see section 5) | connection to fear (desync) | auto | lensing |
| overthinking | p1 panel 6 | 32-36 (298:1326 ... 298:1495) | pet-agitated | uncertainty (59:8729) poster + video | sb-298-1328 | fear | drag to reorganise lights (from brief, not drawn) | fracture |
| rejection | p2 panel 1 | 37-44 (299:1483 ... 299:1738) | pet-agitated then pet-rejected | rejection (59:8735) poster + video | sb-299-1528, cmp-diverge-* | rejection | auto | fade-to-dark |
| darkness | p2 panel 2 | 45-47 (299:1762, 299:1774, 300:1706) | none (teardrop point of light inside the triangle) | MISSING (void) | none | withdrawal (nearly still) | hold target (47: pulse once, halo hint) | hold-bloom |
| withdrawal | p2 panel 3, p3 panel 1 | 48-52 (300:1720 ... 300:1835) | pet-withdrawn | withdrawal (59:8734) poster + video | none | withdrawal then recovery | hold (49, 52) | graph-reveal |
| reflection | p3 panel 2 | 53-57 (300:1868 ... 300:1926) | pet-neutral small (53) / none | MISSING (Graph World art: graph/*.svg) | graph-pet-line, graph-partner-line, cmp-full-* | recovery | tap Yes (right) / No (left), 44 px targets | cut |
| partner-meeting | not in storyboard | none (existing scene 7) | partner-amber-blob-* | real-meeting (59:8728) | none | connection | existing | optical-dissolve |
| partner-moments | not in storyboard | none (existing scene 8) | partner-amber-blob-* | shared-moments (59:8731) | none | connection | existing | optical-dissolve |
| ending-positive | not in storyboard | none (existing scene 9) | partner-amber-blob-* | ending (59:8727) | none | recovery | existing | cut |
| ending-peaceful | not in storyboard (storyboard 57 assumes: No loops to S01) | none | pet-withdrawn recovered light | MISSING | none | recovery | auto | cut |

Beat to frame assignment is my reading of the storyboard order against the brief; the author's own sections are Introduction (1-9), Curiosity (10-18), Connection (19-25), Uncertainty (26-36), Rejection (37-46), Withdrawal (47-49), Recovery (50-57). Open question A3: whether S10 belongs to Uncertainty or starts Rejection.

## 4. Trajectory geometry (`src/data/figma/trajectories.json`)

28 entries `{ id, d, offset?, source, beat, scene, label, space, schematic?, refersTo? }`.
- `graph-pet-line`, `graph-partner-line`: ORIGINAL irregular Graph World roadmap lines, from graph/lines.svg, symbol space 549.5x3050 (Pet line starts (214,100); Partner line starts (540,130)). These are the irregular paths for Following and Reflection. Not modified.
- `cmp-<variant>-line-self|partner`: the ten original Components trajectory variants (braid, converge, cross-knot, diverge, flat, full, oscillate, parallel, rising-beads, tangle), local space 582x200. Beat tags are suggestions.
- `sb-*`: six schematic storyboard curves (`schematic: true`, with `refersTo` naming the original they stand for): 296:841 light trail (curiosity), 296:868 growing thread (following), 297:768 path through node and 297:827 retracting path (connection), 298:1328 residual curve (overthinking), 299:1528 swoosh (rejection). Coordinates are storyboard panel space (360x360); `offset` is the node position in the panel. A panel shows the central 360x225 band of the 1440x900 frame (open question A8), so frame px = (x * 4, (y - 67.5) * 4).
- `sb-genesis-pet-line-presence` (295:683): the original Pet Line as placed in the Presence frame (not schematic).
GAP: no original vector exists for "the other entity's own irregular path"; the only candidates are graph-partner-line (original) and the schematic thread. Motion should sample graph-partner-line.

## 5. Per frame (all 57)

Coordinates are storyboard panel px (360x360); `frame1440` in storyboard.json gives the 1440x900 centre and diameter under the A8 assumption. Pet = user Pet (largest, or the red star / triangle / hexagon), other = the smaller instance. Instance of `Pet / neutral` = main 3:2, `Pet / agitated` 3:87, `Pet / rejected` 3:131, `Pet / withdrawn` 3:150. Schematic items are intended behaviour, not visuals to export.

| # | Frame (cell node, panel node) | Beat | Pet instance (x,y,size) | Other / extra | Schematic meaning | Interaction |
|---|---|---|---|---|---|---|
| 01 | G0a — Origin (295:108, 295:7) | prologue | neutral (genesis clone) 295:58 (164.0,164.5,32.0) | - | gradient: void-blue haze = the Pet has not woken; faint core only | - |
| 02 | G0b — Awakening (295:212, 295:112) | prologue | neutral (genesis clone) 295:163 (162.5,163.0,35.0) | - | ring: thin ring around the Pet = awakening, expands from the Pet | - |
| 03 | G0c — Emergence (295:317, 295:216) | prologue | neutral (genesis clone) 295:267 (164.0,164.5,32.0) | - | line+bead: white thread with a bead under the Pet = the first trajectory starting to be drawn | - |
| 04 | G0d — Trajectory 1 (295:422, 295:321) | prologue | neutral (genesis clone) 295:372 (166.0,171.5,28.0) | - | line: white Pet Line from the top reaching the Pet = trajectory drawn so far (original Graph World Pet Line) | - |
| 05 | G0e — Trajectory 2 (295:527, 295:426) | prologue | neutral (genesis clone) 295:477 (167.5,173.0,25.0) | - | line: Pet Line longer: trajectory keeps being drawn behind the Pet | - |
| 06 | G0f — Trajectory 3 (295:631, 295:531) | prologue | neutral (genesis clone) 295:582 (168.5,174.0,23.0) | - | line: Pet Line longest, Pet smaller/farther: camera pulls back as the line is drawn | - |
| 07 | G0g — Presence (295:944, 295:636) | crowd | neutral (genesis clone) 295:695 (169.1,174.6,21.0) | Light / Other (FX instance) 295:680 (198.1,100.0,75) | violet dot: violet glow top right = another entity with a distinct light; line: Pet Line passing the Pet | - |
| 08 | CROWD — Crowd slot (reserved) (295:949, 295:948) | crowd | - | - | slot: reserved slot: crowd sequence; source frames absent from the file | - |
| 09 | G0h — Pullback (295:1261, 295:953) | crowd | neutral (genesis clone) 295:1012 (182.8,187.0,14.0) | Light / Other (FX instance) 295:997 (178.8,149.0,60) | lines: white Pet Line and orange Partner Line crossing at the Pet = future crossing of paths (Graph World pullback); violet dot: the other entity beside the crossing | - |
| 10 | REF13>S01 i1 — Waves settle into calm Pet (296:415, 296:381) | crowd | neutral 296:394 (108.0,108.0,144.0) | - | sine pair: two intertwined sine waves (blue/orange) across the Pet = waves of the crowd settling into calm, dissolve | - |
| 11 | S01 — Pet alone, crowd at the edge (296:449, 296:418) | crowd | neutral 296:431 (108.0,108.0,144.0) | - | capsules: grey tilted ellipses at the frame edge = the crowd, still, at the periphery | - |
| 12 | S01>S02 i1 — Eyes lean toward the upper right (296:488, 296:453) | crowd | neutral 296:470 (98.8,117.6,153.7) | - | gradient: faint violet glow upper right = presence the Pet leans toward; eyes shift up/right | auto Pet eyes: eyes lean toward the upper right (spring 180/22 on lean) |
| 13 | S02 — Out-of-focus presence senses back (296:547, 296:491) | crowd | neutral 296:529 (59.2,139.2,153.7) | neutral 296:503 (234.0,72.0,72.0) | dashed arcs: dashed arcs next to the out-of-focus other = pulses that sense back, 600 ms ease-out, stagger 80 ms | - |
| 14 | S02>S03 i1 — Focus pull: blur resolves (296:600, 296:551) | curiosity | neutral 296:582 (59.2,139.2,153.7) | neutral 296:558 (230.4,68.4,79.2) | blur: other is blurred and resolves = focus pull, blur 48 to 2 in 500 ms | - |
| 15 | S02>S03 i2 — Zoom in: Pet cluster swells (296:678, 296:603) | curiosity | neutral 296:622 (25.2,205.2,115.2) | neutral 296:604 (226.8,64.8,86.4); neutral 296:640 (75.6,201.6,115.2); neutral 296:658 (50.4,172.8,115.2) | red outline: red scalloped outline around three overlapping Pets = a cluster of Pets swelling with zoom in (scale 1 to 1.4) | drag pinch or drag zoom: zoom in 1 to 1.4, 420 ms; interactive zoom (assumption: zoom is a hold/drag gesture) |
| 16 | S02>S03 i3 — Zoom out: target enters frame (296:760, 296:683) | curiosity | neutral 296:702 (10.8,216.0,100.8) | neutral 296:684 (216.0,72.0,86.4); neutral 296:720 (46.8,214.2,100.8); neutral 296:738 (28.8,192.6,100.8) | curve: grey thin curve between the cluster and the target = link the zoom-out reveals, target enters the frame (scale 1.4 to 0.8); red outline: cluster outline | drag zoom out: zoom out 1.4 to 0.8, 360 ms, interruptible |
| 17 | S03 — Reaching toward the focused Pet (296:842, 296:764) | curiosity | neutral 296:765 (3.6,208.8,100.8) | neutral 296:783 (39.6,207.0,100.8); neutral 296:801 (21.6,185.4,100.8); neutral 296:822 (230.4,86.4,79.2) | ring: thick violet ring around the target = focus target after zoom; violet token because no pink token exists (F2); curve: grey curve from the cluster to the target = reaching toward it | tap ringed Pet (focus target) (266.4,126.0): interactive: zoom in/zoom out to focus; target of the A1 unreadable note |
| 18 | S03>S04 i1 — Ring unwinds into a thread (296:869, 296:847) | following | neutral 296:849 (234.0,90.0,72.0) | - | dashed ring: segmented violet ring around the other = ring unwinding; curve: white curve leaving the ring = a thread unwinding from the ring: path draw 500 ms | - |
| 19 | S04 — Two Pets joined by a path (297:821, 297:766) | following | neutral 297:803 (25.2,277.2,57.6) | neutral 297:779 (28.8,82.8,50.4) | path: two lines meeting at a leaf shaped node = the path that forms between two Pets, drawn in 600 ms; leaf = Graph World node | - |
| 20 | S04>S05 i1 — Path retracts, bodies draw closer (297:870, 297:825) | connection | neutral 297:834 (43.2,115.2,129.6) | neutral 297:852 (226.8,140.4,50.4) | thread: short wavy thread between the Pets = path retracting while bodies draw closer | - |
| 21 | S05 — Membrane ripples toward the small Pet (297:918, 297:873) | connection | neutral 297:880 (36.0,108.0,144.0) | neutral 297:900 (208.8,136.8,50.4) | red scallops: red scalloped rim on the large Pet = membrane ripple (0 to 5 percent amplitude) travelling toward the small Pet | - |
| 22 | S05>S06 i1 — Wobble travels, small Pet leans in (297:967, 297:922) | connection | neutral 297:929 (50.4,108.0,144.0) | neutral 297:949 (184.3,143.6,63.3) | red scallops: rim wobble travels toward the small Pet, which leans in | - |
| 23 | S05>S06 i2 — Outlines touch (overlap 0%) (297:1007, 297:970) | connection | neutral 297:971 (61.2,115.2,129.6) | neutral 297:989 (169.2,115.2,129.6) | sine pair: blue and orange sine waves through both Pets = phases out of sync (tap/drag to align) | drag either Pet: tap/drag interactive: align phases |
| 24 | S05>S06 i3 — Half overlap, phases converge (297:1066, 297:1017) | connection | neutral 297:1030 (82.8,108.0,144.0) | neutral 297:1048 (136.8,111.6,136.8) | sine pair: waves flatten and converge = phases converge, snap when |delta| < 15 deg | drag Pet: snap when |delta| < 15 deg |
| 25 | S06 — Overlapped Pets, phase locked (297:1114, 297:1071) | connection | neutral 297:1078 (95.4,108.0,144.0) | neutral 297:1096 (120.6,108.0,144.0) | glow: soft white glow rising 0.6 to 0.9 = shared light spreading when phase locked | - |
| 26 | S06>S07 i1 — Lock wavers, grey spiral begins (298:1094, 298:1049) | blackhole | neutral 298:1058 (93.6,108.0,144.0) | neutral 298:1076 (122.4,108.0,144.0) | spiral: faint grey spiral begins around the overlap = black hole emerging, rotates 0 to 30 deg in 500 ms | - |
| 27 | S07 — Overlap wrapped in a thick spiral (298:1136, 298:1097) | blackhole | neutral 298:1100 (79.2,126.0,144.0) | neutral 298:1118 (136.8,126.0,144.0) | spiral: thick grey spiral around the overlap = black hole, rotation 20 deg/s loop (clockwise assumed) | - |
| 28 | S07>S08 i1 — Spiral tightens, Pets separate (298:1182, 298:1141) | blackhole | neutral 298:1146 (72.0,90.0,144.0) | neutral 298:1164 (151.2,129.6,144.0) | spiral: spiral tightens; band: diagonal grey band = noise/distance opening between the Pets | - |
| 29 | S07>S08 i2 — Band darkens between them (298:1232, 298:1185) | blackhole | neutral 298:1214 (72.0,72.0,144.0) | neutral 298:1186 (244.8,234.0,72.0) | band: band darkens between the Pets = separation, drift 6 px/s | - |
| 30 | S08 — Separated by a grey band (298:1278, 298:1235) | blackhole | neutral 298:1238 (72.0,72.0,144.0) | neutral 298:1256 (252.0,234.0,72.0) | spiral: spiral around the big Pet; band: grey band separating the two Pets | - |
| 31 | S08>S09 i1 — Band fades, small Pet leaves (298:1322, 298:1283) | blackhole | neutral 298:1304 (90.0,72.0,144.0) | neutral 298:1286 (295.2,277.2,57.6) | spiral: spiral fading, thin; fade: small Pet drifts out of frame faster than it entered | - |
| 32 | S09 — Pet alone (298:1353, 298:1326) | overthinking | neutral 298:1335 (90.0,72.0,144.0) | - | curve: short grey residual curve bottom left = trace left by the departed other | - |
| 33 | S09>S10 i1 — Light edge begins to scatter (298:1390, 298:1357) | overthinking | neutral 298:1370 (108.0,108.0,144.0) | - | polygon: faint white octagon around the Pet = light edge beginning to scatter; gradient: faint violet bokeh in the corners | - |
| 34 | S09>S10 i2 — Spikes emerge, bokeh multiplies (298:1433, 298:1394) | overthinking | neutral 298:1413 (108.0,108.0,144.0) | - | polygon: octagon sharpens into a diamond/star seed = spikes emerging, stagger 30 ms; gradient: bokeh multiplies | - |
| 35 | S09>S10 i3 — Full star, light fully fragmented (298:1492, 298:1436) | overthinking | agitated 298:1473 (108.0,108.0,144.0) | neutral 298:1449 (284.4,32.4,43.2) | star: red star Pet with orange rim = full star (agitated), light fully fragmented; gradient: violet bokeh lights with small faces = light disturbances/other lights | - |
| 36 | S10 — Light crisis: star-spike Pet (298:1593, 298:1495) | overthinking | agitated 298:1574 (108.0,126.0,144.0) | neutral 298:1502 (14.4,259.2,57.6); neutral 298:1526 (277.2,43.2,57.6); neutral 298:1550 (226.8,280.8,50.4) | gradient: several violet bokeh lights with faces around the star = light crisis and disorder; star shimmers 2 s loop under 1 Hz | drag disturbance lights around the star: GlowLab brief: user tries to reorganise them (storyboard shows hold, shimmer only) |
| 37 | S10>R01 i1 — Star recoils, swoosh forms (299:1523, 299:1483) | rejection | agitated 299:1486 (21.6,129.6,136.8) | neutral 299:1505 (208.8,136.8,86.4) | arc: grey thick arc from the star toward the Pet = swoosh forms as the star recoils | - |
| 38 | R01 — Rejection: swoosh between Pets (299:1566, 299:1526) | rejection | agitated 299:1529 (0.0,126.0,144.0) | neutral 299:1548 (190.8,136.8,86.4) | arc: grey arc between the Pets = rejection: removes the shared light | - |
| 39 | R01 i1 — Swoosh draws light from the Pet (299:1611, 299:1571) | rejection | agitated 299:1574 (0.0,126.0,144.0) | neutral 299:1593 (190.8,136.8,86.4) | arc: arc brighter and longer = swoosh draws light from the Pet | - |
| 40 | R01 i2 — Light mostly gone (299:1659, 299:1615) | rejection | agitated 299:1622 (0.0,126.0,144.0) | neutral 299:1641 (190.8,144.0,86.4) | glow: red glow on the star, other Pet dimmer = the light is mostly gone from the other | - |
| 41 | R01>R02 i1 — First cracks at the frame edge (299:1683, 299:1662) | rejection | neutral 299:1665 (144.0,126.0,72.0) | - | cracks: thin white cracks at the upper right frame edge = first cracks, drawn in 240 ms with no flash | - |
| 42 | R02 — Screen cracking (299:1708, 299:1687) | rejection | rejected 299:1690 (126.0,108.0,72.0) | - | cracks: 12 white crack lines radiating from the triangle = screen cracking, propagate 400 ms stagger 40 ms | - |
| 43 | R02 i1 — Shards lift and refract (299:1735, 299:1714) | rejection | rejected 299:1717 (129.6,118.8,64.8) | - | cracks: 16 crack lines, shards lift and refract | - |
| 44 | R02>R03 i1 — Shards fall away (299:1759, 299:1738) | darkness | rejected 299:1741 (162.0,162.0,36.0) | - | cracks: grey cracks drooping downward = shards fall away | - |
| 45 | R02>R03 i2 — Only a point of light remains (299:1771, 299:1762) | darkness | - | - | point: white teardrop point of light with soft halo = only a point of light remains | - |
| 46 | R03 — Everything turns off (299:1783, 299:1774) | darkness | - | - | point: smaller teardrop = everything turns off, hold 1200 ms | - |
| 47 | R03>R04 i1 — Point of light pulses once, halo hints (300:1717, 300:1706) | darkness | - | - | ring: thin circle around the point = halo hint, point pulses once (<= 1 Hz) | - |
| 48 | R04 — Withdrawal: small angular Pet in a halo (300:1743, 300:1720) | withdrawal | withdrawn 300:1723 (140.4,140.4,79.2) | - | circle: large thin circle with radial dim gradient = halo of the withdrawn Pet; bars beside eyes (A5) | - |
| 49 | R04 i1 — Slow hold, narrowest (300:1771, 300:1748) | withdrawal | withdrawn 300:1751 (144.0,144.0,72.0) | - | circle: halo narrowest = slow hold, 2400 ms | hold withdrawn Pet (180.0,180.0): slow hold, halo narrowest |
| 50 | R04>P01 i1 — Halo rekindles from inside (300:1806, 300:1777) | withdrawal | withdrawn 300:1786 (140.4,140.4,79.2) | - | gradient: halo brightens from the inside = light rekindles from inside (900 ms, slower than rejection) | - |
| 51 | R04>P01 i2 — Outer organic ring forms (300:1832, 300:1809) | withdrawal | withdrawn 300:1814 (136.8,136.8,86.4) | - | ring: organic irregular ring being drawn outside the halo = outer ring forms, path draw 800 ms | - |
| 52 | P01 — Help refind your light (300:1864, 300:1835) | withdrawal | withdrawn 300:1846 (136.8,136.8,86.4) | - | ring: complete irregular outer ring + inner circle = own light refound; hold, glow 0.7 | hold withdrawn Pet (180.0,180.0): hold, glow 0.7: help to refind your light |
| 53 | P01>P02 i1 — Light gathers upward (300:1891, 300:1868) | reflection | neutral 300:1873 (151.2,115.2,57.6) | - | line: vertical line from the top edge = light gathers upward; circle: small Pet in a ring at the lower middle | - |
| 54 | P01>P02 i2 — Ray descends (300:1899, 300:1894) | reflection | - | - | line: ray descends from the top edge, tick on the left edge = ray draws in 700 ms | - |
| 55 | P02 — Ray and a choice (300:1907, 300:1902) | reflection | - | - | ray: ray with a hook at its tip = ray leading to a choice; two 44 px targets | tap choice targets 44 px each: yes right, no left (assumed, A6) |
| 56 | P02 i1 — Choice: yes (preview) (300:1922, 300:1913) | reflection | - | - | ray: full-length vertical ray; targets: yes target (right, bright) and no target (left, dim) | tap yes target (266.0,288.0): Tip cue / on=yes; 44 px |
| 57 | P02 i2 — Choice: no (preview) (300:1935, 300:1926) | reflection | - | - | ray: shorter dimmer ray; targets: no target (left, bright) and yes target (right, dim) | tap no target (108.0,288.0): Tip cue / on=no; 44 px; assumed: loop to S01 (storyboard) -- narrative brief says peaceful ending |

## 6. Gaps and open questions

- Background videos: supplied by the owner (2026-12-08), see section 2 "Videos in the repo".
- Crowd sequence: storyboard slot 295:948 is empty (open question F1); no crowd frames exist in the file. The crowd is drawn only as grey tilted ellipses at the frame edge in S01-S03 (frames 11-17), reusable as schematic cues only.
- Storyboard pink focus ring is drawn violet (F2, no pink token); the brief asks for a pink accent ring: use the other's colour token (otherViolet #7a70d6) until decided.
- No dedicated components for: Shy lean variant, worried variant, other entity body, other-figure "gone" exports, Black hole (spiral is schematic), light disturbances, shards.
- Frame 57 (No) assumes a loop to S01; the narrative brief says a peaceful ending (no original background for it).
- A5 side bars beside the hexagon's eyes are vector overlays (300:1742 etc.), not part of the component.
- Page 295:2 was still being edited while this was extracted (an "Open questions" section appeared mid-task); re-run if frames change.
