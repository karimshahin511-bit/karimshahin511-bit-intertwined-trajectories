import { Effect, BlendFunction } from 'postprocessing'
import * as THREE from 'three'

/**
 * One post-processing pass for the optical transitions (artistic, lensing-INSPIRED; none of it is a physics simulation):
 *  - zoom: focus pull / tap-zoom-into-light. A blur resolves while the view zooms toward a point of light and back out.
 *  - hole: black-hole lensing: a clockwise spiral (20 deg/s) bends the frame around a centre, and the light (the shared
 *    light of the overlap) is absorbed toward grey and dark as it nears the horizon.
 *  - frac: fracture: cracks propagate in from the frame edge (400 ms, 40 ms stagger), shards lift and refract, then fall
 *    away; a protected radius around the centre keeps the Pet (the point of light) untouched.
 * Every branch is skipped by a uniform test when its progress is 0 (the pass costs one texture read when idle).
 * Reduced motion: no distortion at all; each branch becomes a plain dip-to-veil crossfade.
 */
const frag = /* glsl */ `
uniform float uZoom; uniform float uHole; uniform float uFrac;
uniform vec2 uCz; uniform vec2 uCh; uniform vec2 uCf;
uniform float uKeep; uniform float uAspect; uniform float uTime; uniform float uReduced; uniform float uQuality;
const float OPI = 3.14159265;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p){ return vec2(h21(p), h21(p + 17.31)); }
vec2 rot(vec2 v, float a){ float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
vec3 tap(vec2 uv){ return texture2D(inputBuffer, clamp(uv, 0.001, 0.999)).rgb; }

// nearest jittered cell centre, its id and the distance to the nearest cell border
void voronoi(vec2 p, out vec2 cc, out vec2 id, out float border){
  vec2 ip = floor(p); float d1 = 9.0; vec2 c1 = vec2(0.0); vec2 i1 = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = ip + vec2(float(x), float(y)); vec2 o = g + 0.15 + 0.7 * h22(g);
    float d = dot(p - o, p - o); if (d < d1) { d1 = d; c1 = o; i1 = g; }
  }
  float db = 9.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 g = ip + vec2(float(x), float(y)); vec2 o = g + 0.15 + 0.7 * h22(g);
    if (dot(o - c1, o - c1) > 1e-5) db = min(db, dot(p - 0.5 * (c1 + o), normalize(o - c1)));
  }
  cc = c1; id = i1; border = abs(db);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
  if (uZoom + uHole + uFrac < 0.0005) { outputColor = inputColor; return; }
  vec3 col = inputColor.rgb;
  float veil = 0.0;

  // ---------------------------------------------------------------- focus pull / zoom into the light
  if (uZoom > 0.0005) {
    float p = uZoom;
    float i = sin(OPI * p);                      // 0 -> 1 -> 0: in, then back out on the other side
    if (uReduced > 0.5) veil = max(veil, 0.55 * i);
    else {
      vec2 d = uv - uCz;
      float zk = 1.0 + 1.6 * i * i;               // magnification toward the point of light
      vec2 s0 = uCz + d / zk;
      float blur = 0.05 * (1.0 - p) * (1.0 - p) + 0.02 * i; // the blur resolves as the pull completes
      vec3 acc = vec3(0.0); float wsum = 0.0;
      int N = uQuality > 0.5 ? 6 : 3;
      for (int k = 0; k < 6; k++) {
        if (k >= N) break;
        float f = float(k) / float(N - 1) - 0.5;
        float w = 1.0 - abs(f) * 0.9;
        acc += tap(uCz + (s0 - uCz) * (1.0 + f * blur * 6.0)) * w; wsum += w;
      }
      col = acc / wsum;
      vec2 da = d; da.x *= uAspect;
      float g = exp(-dot(da, da) / (0.012 + 0.16 * i * i)) * i * i * 0.3;   // the point of light swells, capped (no flash)
      col += vec3(0.80, 0.86, 1.0) * g;
    }
  }

  // ---------------------------------------------------------------- black hole: lensing + absorption of the shared light
  if (uHole > 0.0005) {
    float h = uHole;
    if (uReduced > 0.5) {
      vec2 d = uv - uCh; d.x *= uAspect;
      veil = max(veil, 0.5 * h * exp(-dot(d, d) * 5.0));
    } else {
      vec2 d = uv - uCh; d.x *= uAspect;
      float r = length(d);
      float rs = 0.17 * smoothstep(0.0, 0.7, h);                           // horizon scale (screen heights)
      float turn = -uTime * 0.349;                                          // clockwise, 20 deg/s
      float ang = turn * smoothstep(0.0, 0.3, h) - 3.2 * h * rs / (r + 0.35 * rs + 1e-3); // spiral winds tighter toward the centre
      vec2 dr = rot(d, ang);
      float rl = r + 0.9 * rs * rs / (r + 0.25 * rs + 1e-3);              // lens: the frame is pulled in around the centre
      vec2 sd = dr * (rl / max(r, 1e-4));
      vec2 suv = uCh + vec2(sd.x / uAspect, sd.y);
      col = tap(suv);
      // absorption: shared light goes grey, then dark, toward the horizon; a grey spiral band wraps the overlap
      float att = exp(-h * 1.6 * rs / (r + 0.55 * rs + 1e-3));
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma * 0.55), col, att);
      float arm = 0.5 + 0.5 * sin(3.0 * atan(dr.y, dr.x) + 11.0 * log(r + 0.02) - uTime * 0.6);
      col *= 1.0 - 0.32 * h * arm * exp(-r * 4.2 / (0.4 + rs * 3.0));
      float hor = smoothstep(0.55 * rs, 0.35 * rs, r) * h;                  // event horizon
      float ring = exp(-pow((r - 0.62 * rs) / (0.05 * rs + 1e-3), 2.0)) * h * 0.28; // thin soft ring (artistic photon ring)
      col = mix(col, vec3(0.012, 0.012, 0.018), hor) + vec3(0.62, 0.64, 0.72) * ring * (1.0 - hor);
    }
  }

  // ---------------------------------------------------------------- fracture: edge cracks, lift + refract, fall away
  if (uFrac > 0.0005) {
    float p = uFrac;
    if (uReduced > 0.5) veil = max(veil, 0.5 * sin(OPI * p));
    else {
      vec2 q = vec2((uv.x - 0.5) * uAspect, uv.y - 0.5) * 7.0;
      vec2 cc; vec2 id; float bd;
      voronoi(q, cc, id, bd);
      vec2 cuv = vec2(cc.x / 7.0 / uAspect + 0.5, cc.y / 7.0 + 0.5);
      // distance from the frame edge orders the crack arrival: cracks come in from the edge (400 ms of a 1.6 s run, 40 ms stagger)
      vec2 ed = min(uv, 1.0 - uv);
      float edgeD = min(ed.x * uAspect, ed.y) / (0.5);
      float arrive = clamp(p / 0.25 - edgeD * 1.15 - h21(id) * 0.1, 0.0, 1.0);   // 0..1 per crack
      float crack = (1.0 - smoothstep(0.0, 0.035 + 0.05 * smoothstep(0.25, 0.6, p), bd)) * smoothstep(0.0, 0.3, arrive);
      float lift = smoothstep(0.25, 0.62, p);
      float fall = smoothstep(0.5 + 0.2 * h21(id + 3.0), 1.0, p);
      vec2 dc = uv - uCf; dc.x *= uAspect;
      float away = smoothstep(uKeep, uKeep * 1.5, length(dc));                   // the Pet's point of light stays whole
      float lf = lift * away;
      vec2 out2 = normalize(cuv - uCf + 1e-4);
      float ang = (h21(id + 9.0) - 0.5) * 0.14 * lf;
      vec2 rel = uv - cuv;
      vec2 src = cuv + rot(rel, -ang) / (1.0 - 0.05 * lf) - out2 * 0.02 * lf + vec2(0.0, fall * fall * 0.7 * away);
      float ca = 0.0045 * lf * (0.4 + crack);                                    // shards refract: a faint chromatic split
      col = vec3(tap(src + out2 * ca).r, tap(src).g, tap(src - out2 * ca).b);
      float gone = fall * away;
      col = mix(col, vec3(0.025, 0.026, 0.034), clamp(gone * 1.2, 0.0, 1.0));
      col += vec3(0.7, 0.76, 0.95) * crack * 0.3 * (1.0 - gone) * smoothstep(0.0, 0.2, arrive); // cracks catch light (steady, no flash)
      col *= 1.0 - 0.18 * crack * lf;
    }
  }

  col = mix(col, vec3(0.03, 0.03, 0.045), clamp(veil, 0.0, 1.0));
  outputColor = vec4(col, inputColor.a);
}
`

export class OpticalTransitionEffect extends Effect {
  constructor() {
    super('OpticalTransitionEffect', frag, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ['uZoom', new THREE.Uniform(0)],
        ['uHole', new THREE.Uniform(0)],
        ['uFrac', new THREE.Uniform(0)],
        ['uCz', new THREE.Uniform(new THREE.Vector2(0.5, 0.5))],
        ['uCh', new THREE.Uniform(new THREE.Vector2(0.5, 0.5))],
        ['uCf', new THREE.Uniform(new THREE.Vector2(0.5, 0.5))],
        ['uKeep', new THREE.Uniform(0.1)],
        ['uAspect', new THREE.Uniform(1.6)],
        ['uTime', new THREE.Uniform(0)],
        ['uReduced', new THREE.Uniform(0)],
        ['uQuality', new THREE.Uniform(1)],
      ]),
    })
  }
  set(name: string, v: number): void {
    const u = this.uniforms.get(name)
    if (u) u.value = v
  }
  vec(name: string): THREE.Vector2 {
    return this.uniforms.get(name)!.value as THREE.Vector2
  }
}
