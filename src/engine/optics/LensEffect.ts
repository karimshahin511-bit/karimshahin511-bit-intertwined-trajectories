import { Effect } from 'postprocessing'
import * as THREE from 'three'

/**
 * The look of the whole experience: light seen through a soft lens, finished like night-time film ("soft neon noir",
 * owner style brief 2026-12-13). One pass on the final composite:
 *  - camera: a smooth shake offset and a slow dizzy spin of the whole frame (src/engine/emotionFx.ts drives both);
 *  - softness: a small ring blur mixed in, so every edge is a little out of focus;
 *  - chromatic aberration: a radial lens fringe, plus a vertical split (warm up, cool down) that grows with emotion;
 *  - colour = emotion: a soft glow of the moment's colour behind the scene and a coloured edge vignette that pulses
 *    with the heartbeat; the ground warms from #0d0e10 toward #150b11 in romantic moments;
 *  - colour drain: saturation drains from the centre outward in lonely moments and comes back with hope;
 *  - light flash: a short additive wash of the emotion's colour;
 *  - film grain: fine monochrome noise re-randomised every frame, a little stronger in the dark.
 * Reduced motion keeps the grain still (and emotionFx sends no shake or spin).
 */
const FRAG = /* glsl */ `
uniform float uTime;
uniform float uSoft;
uniform float uCA;
uniform float uGrain;
uniform vec2 uShake;
uniform float uSpin;
uniform float uCAv;
uniform vec3 uTint;
uniform float uTintAmt;
uniform float uPulse;
uniform float uDrain;
uniform float uWarm;
uniform vec3 uFlash;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void mainUv(inout vec2 uv) {
  vec2 p = uv - 0.5;
  float asp = resolution.x / resolution.y;
  p.x *= asp;
  float s = sin(uSpin), c = cos(uSpin);
  p = mat2(c, -s, s, c) * p / (1.0 + 0.8 * abs(uSpin)); // scaled up a little while it sways, so no edge shows
  p.x /= asp;
  uv = p + 0.5 + uShake;
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  // softness: an 8-tap ring, 2.5 px out
  vec3 ring = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7853982;
    ring += texture2D(inputBuffer, uv + vec2(cos(a), sin(a)) * texelSize * 2.5).rgb;
  }
  c = mix(c, ring / 8.0, uSoft);
  // lens fringe, growing toward the edges
  vec2 d = uv - 0.5;
  vec2 shift = d * uCA * (0.35 + 1.3 * dot(d, d) * 4.0);
  c.r = mix(c.r, texture2D(inputBuffer, uv + shift).r, 0.8);
  c.b = mix(c.b, texture2D(inputBuffer, uv - shift).b, 0.8);
  // emotional split: a warm copy up, a cool copy down (1-3 px)
  vec2 o = vec2(0.0, uCAv * texelSize.y);
  vec3 up = texture2D(inputBuffer, uv + o).rgb;
  vec3 dn = texture2D(inputBuffer, uv - o).rgb;
  c += (vec3(1.0, 0.45, 0.7) * max(up - c, 0.0) + vec3(0.55, 0.45, 1.0) * max(dn - c, 0.0)) * 0.35;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  vec2 q = d * vec2(resolution.x / resolution.y, 1.0);
  float r = length(q);
  // colour drain, spreading from the centre
  float reach = uDrain * 1.4;
  float mask = 1.0 - smoothstep(reach - 0.25, reach + 0.1, r);
  c = mix(c, vec3(l), clamp(uDrain * mask, 0.0, 0.92));
  // the ground warms toward #150b11 (only the dark is touched)
  c += vec3(0.031, -0.012, 0.004) * uWarm * (1.0 - smoothstep(0.0, 0.12, l));
  // colour = emotion: a soft glow behind the scene, an edge vignette pulsing with the heart
  float behind = exp(-r * r * 3.2);
  float edge = smoothstep(0.38, 0.95, r);
  c += uTint * uTintAmt * (0.035 * behind + edge * (0.035 + 0.09 * uPulse));
  // a short light flash
  c += uFlash * 0.3;
  // grain, a little stronger in the dark
  float n = hash(floor(uv * resolution) + floor(uTime * 24.0) * 17.0) - 0.5;
  c += n * uGrain * (0.55 + 0.45 * (1.0 - clamp(l, 0.0, 1.0)));
  outputColor = vec4(c, inputColor.a);
}
`

export class LensEffect extends Effect {
  constructor({ soft = 0.3, ca = 0.004, grain = 0.055 } = {}) {
    super('LensEffect', FRAG, {
      uniforms: new Map<string, THREE.Uniform>([
        ['uTime', new THREE.Uniform(0)],
        ['uSoft', new THREE.Uniform(soft)],
        ['uCA', new THREE.Uniform(ca)],
        ['uGrain', new THREE.Uniform(grain)],
        ['uShake', new THREE.Uniform(new THREE.Vector2())],
        ['uSpin', new THREE.Uniform(0)],
        ['uCAv', new THREE.Uniform(1)],
        ['uTint', new THREE.Uniform(new THREE.Vector3(0.94, 0.95, 1))],
        ['uTintAmt', new THREE.Uniform(0.3)],
        ['uPulse', new THREE.Uniform(0)],
        ['uDrain', new THREE.Uniform(0)],
        ['uWarm', new THREE.Uniform(0)],
        ['uFlash', new THREE.Uniform(new THREE.Vector3())],
      ]),
    })
  }
  /** Still grain for reduced motion. */
  still = false
  /** Set the emotional look for this frame (values from src/engine/emotionFx.ts). */
  feel(f: { offset: [number, number]; angle: number; ca: number; tint: [number, number, number]; tintAmt: number; pulse: number; drain: number; warm: number; flash: number; flashColor: [number, number, number] }, w: number, h: number, dpr: number): void {
    const u = this.uniforms
    ;(u.get('uShake')!.value as THREE.Vector2).set(f.offset[0] / Math.max(1, w), -f.offset[1] / Math.max(1, h))
    u.get('uSpin')!.value = f.angle
    u.get('uCAv')!.value = f.ca * dpr
    ;(u.get('uTint')!.value as THREE.Vector3).set(...f.tint)
    u.get('uTintAmt')!.value = f.tintAmt
    u.get('uPulse')!.value = f.pulse
    u.get('uDrain')!.value = f.drain
    u.get('uWarm')!.value = f.warm
    ;(u.get('uFlash')!.value as THREE.Vector3).set(f.flashColor[0] * f.flash, f.flashColor[1] * f.flash, f.flashColor[2] * f.flash)
  }
  update(_r: THREE.WebGLRenderer, _i: THREE.WebGLRenderTarget, dt?: number): void {
    if (!this.still) (this.uniforms.get('uTime') as THREE.Uniform<number>).value += dt ?? 0
  }
}
