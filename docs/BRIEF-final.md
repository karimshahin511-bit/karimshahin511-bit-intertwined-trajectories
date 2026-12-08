# Final integration brief (internal, not shipped)

Source of truth order: the handwritten storyboard defines the narrative, Figma defines visual identity and geometry,
GlowLab contributes cinematic and computational techniques, research informs motion and interaction. The existing
Three.js project is the foundation: reuse modules, no restart, no redesign. Do NOT modify the Figma file.

Sources:
- Storyboard sketches (3 pages): /tmp/claude-0/s/189494965801/scratchpad/sources/storyboard-sketches.pdf
  - p1: crowd of ellipses around the Pet -> CURIOSITY: the Pet meets one entity with a distinct light, a pink accent ring
    appears around the Pet ("play with zoom in / zoom out and graph") -> following an irregular trajectory -> CONNECTION
    (Happy cloud Pet, the two entities overlap as an infinity) -> UNCERTAINTY: a black hole spiral in the infinity, the
    other drifts away -> Pet alone -> the spiky Pet amid light disturbances ("light, crisis and disorder").
  - p2: REJECTION: the spiky Pet approaches, the other turns away ("rejects you -> it removes the light you had in
    common"); the scene starts to break (cracks), the Pet becomes a sad triangle; "everything turns off" (only a
    small triangle); WITHDRAWAL: hexagon Pet inside a circle.
  - p3: "hold to refind your light" (glow returns around the hexagon); a graph line view: "possibility to unlock a new
    connection: yes or no".
- Research atlas: /tmp/claude-0/s/189494965801/scratchpad/sources/research-atlas.pdf (pp 15-20: Roberti, Turati &
  Actis-Grosso 2024, doi 10.1371/journal.pone.0301896: fearful parabolic jump + shaking and return; happy wavelike
  motion growing to bursts; neutral translational; fear recognised faster than happiness, so give positive scenes
  distinctive reciprocal actions). Also Heider & Simmel 1944, Ratajska, Brown & Chabris 2020, Marañes, Gutierrez &
  Serrano 2024 (attention through motion, framing, controlled luminous emphasis; no competing effects at key events).
- GlowLab prototype: reference/glowlab-prototype.html
- Figma: file key d8ONOIFeTe1Tnd2XbVTWbH (read only).

## Narrative (exact)
1. Prologue: GlowLab cinematic intro (continuous luminous trajectory, planets, birth of the Pet) + constrained elastic
   customisation. No calendar / days / time-passing step.
2. Crowd & unexpected encounter: holding slows the crowd. One entity has a distinctive luminous field; once discovered,
   time stays slowed. Tapping its light triggers a cinematic transition into the existing animated Curiosity background.
3. Curiosity: original Shy component. Cautious approach (hesitation, acceleration, deceleration). Intensity strengthens
   heartbeat, subtle surface deformation, light. A small accent of the other's colour appears around the Pet's original
   aura and persists through the relationship.
4. Following: the Pet follows the other's irregular trajectory (GlowLab procedural movement, camera tracking, spline
   interpolation, ORIGINAL Figma path geometry). After ~5-6 s they catch up -> transition into the Connection background.
5. Connection: original Happy component. Increasingly coordinated motion, synchronised pulses, interacting fields;
   trajectories intertwine with the infinity-shaped background; shared accent grows; both keep their identity.
6. Black hole: emerges at the centre of the infinity, distorts and absorbs the shared light; motion desynchronises; the
   optical distortion transitions into the Uncertainty background. Pet central, the other detaches and gently disappears.
7. Overthinking: original spiky component; irregular kinematics, oscillation, hesitation, luminous disturbances around.
   The user tries to reorganise them (direct interaction); each action gives local feedback; full control impossible.
   Restrained, readable.
8. Final attempt & rejection: the unstable Pet makes one last approach; the other independently withdraws; the shared
   accent progressively disappears. No implication that persistence could force reciprocity. The environment fractures
   into the existing Shattered/Rejection background; Pet becomes the original sad triangular component.
9. Darkness: environment and Pet light fade; only a faint internal gradient inside the triangle; a discoverable hold
   target; subtle motion; quiet.
10. Withdrawal & recovery: holding the triangle turns it into the original hexagonal Withdrawal component and triggers the
    animated Withdrawal background; continuing to hold restores its OWN luminous field (not the shared colour).
11. Reflection & choice: Graph World reveals the completed trajectories; minimal explicit choice "Open to a new
    connection?" Yes / No. No: peaceful ending with the recovered individual light. Yes: unlocks the existing Partner
    scenes (Real Meeting, Shared Moments) and the existing positive Ending. Both are complete endings.

## System rules
- Relational light: `src/engine/relational.ts` (contract). Narrative writes targets with `setRelational`, never the
  live values. The same state drives material, aura, environment, transitions and motion.
- Heartbeat: `heartbeat` in the same file is the ONLY source of camera zoom pulsation (already wired in Host). GlowLab
  camera tracking stays separate. Reduced motion: no pulse.
- Affective trajectories: `src/motion/affect/types.ts` (contract). Authored Figma geometry is never replaced; motion
  samples it by arc length; profiles are bounded and deterministic (seeded).
- Interaction vocabulary: tap, hold, drag only. Every action: signifier on / near the target, constraints, immediate
  feedback, continuous progress where relevant, recognisable completion. Signifiers disappear after discovery. No
  tutorials, overlays, permanent arrows, invisible hotspots or paragraphs. Touch targets >= 44 px.
- Text minimal, existing typography. No research, docs or QA UI in the experience.
- Sound: event hooks only (`onHeartbeat`, narrative events); no invented music.
- Use only original assets. Do not invent missing visuals: leave a clearly named slot and report it.
- Skills: read .claude/skills/impeccable/SKILL.md and .claude/skills/emil-design-eng/SKILL.md before designing.
- Commits: small, descriptive, no model names, end with the two attribution lines used in this repo's history.
- Testing: software GL here runs ~2.5 fps; frame-time clamps make timers ~8x slower in headless tests. Use `?test`
  debug hooks (`window.__IT_DEBUG`, `__IT_GO`, `__IT_B`) to jump and observe; do not loosen assertions to hide bugs.

## Ownership (to avoid conflicting edits)
- Figma & Asset Specialist: public/assets/**, src/data/figma/**, src/narrative/assets.ts, docs/scene-asset-manifest.md
- Computational Motion Engineer: src/motion/** (incl. affect/*), src/characters/CharacterSprite.tsx motion hookup only
- Optical & Shader Engineer: src/shaders/**, src/engine/{LightField,Atmosphere,postfx}.*, src/engine/optics/** (new),
  src/characters/contourRender.ts, material parts of CharacterSprite
- Narrative & Interaction Engineer: src/narrative/** (except assets.ts), src/state/**, src/data/journey.ts,
  src/scenes/**, src/ui/**, src/graph/**, e2e/**
- Main agent: src/engine/{Host,relational}.ts, architecture, merges, docs/README, final validation.
- UX & Runtime QA Specialist: runs after integration; fixes go back to the owner area.
