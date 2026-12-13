import { Effect } from 'postprocessing'
import * as THREE from 'three'

/**
 * The look of the whole experience (owner reference: the GlowLab photos): light seen through a soft lens.
 *  - softness: a small ring blur mixed in, so every edge is a little out of focus;
 *  - chromatic fringe: red and blue split apart toward the edges of the frame, as in a real lens;
 *  - film grain: fine moving noise, strongest in the dark, so the black has texture instead of being flat.
 * One pass, one texture read per tap; reduced motion keeps the grain still.
 */
const FRAG = /* glsl */ `
uniform float uTime;
uniform float uSoft;
uniform float uCA;
uniform float uGrain;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  // softness: an 8-tap ring, 2.5 px out
  vec3 ring = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7853982;
    ring += texture2D(inputBuffer, uv + vec2(cos(a), sin(a)) * texelSize * 2.5).rgb;
  }
  c = mix(c, ring / 8.0, uSoft);
  // chromatic fringe, growing toward the edges
  vec2 d = uv - 0.5;
  vec2 shift = d * uCA * (0.35 + 1.3 * dot(d, d) * 4.0);
  c.r = mix(c.r, texture2D(inputBuffer, uv + shift).r, 0.8);
  c.b = mix(c.b, texture2D(inputBuffer, uv - shift).b, 0.8);
  // grain, a little stronger in the dark
  float n = hash(floor(uv * resolution) + floor(uTime * 24.0) * 17.0) - 0.5;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c += n * uGrain * (0.55 + 0.45 * (1.0 - clamp(l, 0.0, 1.0)));
  outputColor = vec4(c, inputColor.a);
}
`

export class LensEffect extends Effect {
  constructor({ soft = 0.35, ca = 0.004, grain = 0.06 } = {}) {
    super('LensEffect', FRAG, {
      uniforms: new Map<string, THREE.Uniform>([
        ['uTime', new THREE.Uniform(0)],
        ['uSoft', new THREE.Uniform(soft)],
        ['uCA', new THREE.Uniform(ca)],
        ['uGrain', new THREE.Uniform(grain)],
      ]),
    })
  }
  /** Still grain for reduced motion. */
  still = false
  update(_r: THREE.WebGLRenderer, _i: THREE.WebGLRenderTarget, dt?: number): void {
    if (!this.still) (this.uniforms.get('uTime') as THREE.Uniform<number>).value += dt ?? 0
  }
}
