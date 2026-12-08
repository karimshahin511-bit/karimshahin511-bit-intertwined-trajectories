# Research-to-implementation traceability

What each source informed, where it lives in the code, and how sure we are. "Design hypothesis" means the
mapping is ours and needs validation with users; nothing in the site claims a scientific effect.

## Affective motion: Roberti, Turati & Actis-Grosso (2024), doi 10.1371/journal.pone.0301896 (Atlas pp. 15-20)

| Finding (atlas page) | Implementation | Status |
|---|---|---|
| Fear: parabolic jump, shaking, return (Fig 1a, p15) | `PROFILES.fear`: `departure` (rate, height, duration, shake) and disrupted acceleration in `AffectMover` (`src/motion/affect/profiles.ts`, `mover.ts`). Used in Overthinking and Uncertainty. | Adapted from the stimulus; applying it to a trajectory line is a design hypothesis |
| Happiness: wave-like motion growing to bursts (Fig 1b, p15) | `PROFILES.connection`: normal oscillation with amplitude `growth` along the path, plus Kuramoto phase coupling to the other entity (`sync.ts`) | Adapted; the coupling is ours |
| Neutral: translational movement (Fig 1c, p15) | `PROFILES.neutral` | Adapted |
| Speed and acceleration differ between categories (Fig 2, p16) | Separate `speed`, `speedVar` and `accel` caps per profile; `speedCap()` and `accelCap()` are enforced and unit-tested | Parameters are separate; values are tuned by eye, not taken from the paper's m/s |
| Fear is recognised faster than happiness (Fig 4, p18) | Positive beats (Connection, Shared Moments) get distinctive reciprocal actions: phase convergence by tap/drag, mutual light, overlap. Uncertainty does not rely on colour or text. | Design response; recognition is untested |
| Age changes recognition speed (Fig 5, p19) | No age-specific behaviour. QA notes recommend testing with the intended audience. | Not implemented (by design) |
| Mouse paths show response competition (Fig 6, p20) | Not used as an input metric: free exploration is not the paper's forced-choice task. | Deliberately not applied |
| Curiosity, rejection, withdrawal, recovery | `PROFILES.curiosity` (hesitation, controlled deceleration), `rejection` (independent divergence, coordination lost), `withdrawal` (reduced energy), `recovery` (withdrawal blended to neutral) | Design hypotheses with no paper counterpart; `PROFILE_SOURCES` documents this |

Geometry and timing are separated. The authored Figma paths (`src/data/figma/trajectories.json`) are sampled by arc
length (`buildArcPath`). Profiles only change timing and bounded offsets around the path (`maxOffset()`); they never
replace its shape. Variation is seeded, so repeats stay organic but consistent.

## Social behaviour and attention

| Source | Implementation |
|---|---|
| Heider & Simmel (1944): intention read from spatial behaviour | Approach with hesitation (Curiosity), following and catching up (Following), overlap and phase lock (Connection), independent withdrawal (Rejection). The other entity has its own agency: it is never steered by the user. |
| Ratajska, Brown & Chabris (2020): consistent vocabulary; anticipation, action, response, consequence, recovery | One interaction vocabulary (tap, hold, drag). Each interaction has a signifier, immediate feedback, progress for holds and a completion state. Rejection is shown through non-reciprocity and growing distance, never explained in text. |
| Marañes, Gutierrez & Serrano (2024): attention through motion, framing and light; avoid competing effects | Camera tracking frames the acting entity (`TrackingCamera`). Luminous emphasis marks the one entity to find in the crowd. Optical transitions run one at a time, and narrative text is suppressed during them. |

## Optics (physically informed, partly artistic)

| Principle (PBR 4e, three.js docs) | Implementation (`src/shaders/optics.glsl.ts`, `src/engine/optics/`) | Classification |
|---|---|---|
| Fresnel reflection | Schlick approximation drives the glass rim | Physically based approximation |
| Snell's law, refraction | Screen-space offset of the backdrop through the glass (skipped on low quality and with reduced motion) | Physically informed approximation |
| Beer–Lambert attenuation | Body opacity from contour thickness, fitted to the original art's alpha | Physically informed, fitted to art |
| Distance-dependent illumination | Mutual illumination: softened inverse-square tint on the facing side (`lightReceived`) | Physically informed |
| Scattering | Two-lobe halo | Scattering-inspired (artistic) |
| Linear-space mixing, tone mapping | Relational light mixed in linear space with one tone curve inside the shaders; the global pipeline stays sRGB to match Figma 1:1 | Partial: legacy character glow is still display-space |
| Persistent emotional light | `relational` state (`src/engine/relational.ts`): individual, shared, accent, intensity, coherence, absorb | Stored emissive state (artistic) |
| Black hole | Lensing-inspired screen-space spiral plus absorption of the shared light | Artistic, not a simulation |
| Behavioural phase | Kuramoto phase of breathing and pulses | Behavioural, not electromagnetic |

## Heartbeat

`heartbeat` (`src/engine/relational.ts`) is the only source of camera zoom pulsation (Host, at most 1.2 % per beat). Rate
goes from 50 to 120 bpm and amplitude rises with `relational.intensity`. The same state drives the Pet's
area-preserving body pulse (`heartbeatDeform`, at most 3.5 % squash) and light modulation, and `onHeartbeat` is the
hook for future heartbeat audio. GlowLab camera tracking is separate and never zooms. With reduced motion there is no
pulse and no deformation.

## Not claimed

- No universal synchronisation threshold (for example 100 ms) is assumed.
- No measured emotional effect of the trajectories is claimed; profiles need user validation.
- Stronger visual immersion is not assumed to improve comprehension; effects are restrained at key narrative events.
