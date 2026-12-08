import * as THREE from 'three'

/**
 * Light shapes for the opening flight: 4-point star with a glow, anamorphic horizontal flare, and an expanding ring.
 * One quad shader (mode picks the shape), premultiplied additive. Quad is 1x1, scaled to the diameter in world units.
 */
const vert = /* glsl */ `
varying vec2 vP;
void main(){ vP = (uv - 0.5) * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
const frag = /* glsl */ `
precision highp float;
varying vec2 vP;
uniform float uMode; uniform vec3 uColor; uniform vec3 uCore; uniform float uAlpha; uniform float uAux;
void main(){
  vec2 p = vP;
  float r = length(p);
  float v = 0.0;
  vec3 col = uColor;
  if (uMode < 0.5) {
    // 4-point star: soft glow + concave-sided points
    float glow = exp(-r * r * 9.0) * 0.6;
    vec2 q = p / 0.42;
    float a = pow(abs(q.x), 0.62) + pow(abs(q.y), 0.62);
    float star = 1.0 - smoothstep(0.82, 1.0, a);
    v = glow + star * 0.9;
    col = mix(uColor, uCore, clamp(star, 0.0, 1.0));
  } else if (uMode < 1.5) {
    // anamorphic flare: long thin streak, short vertical streak, round core
    float h = exp(-abs(p.x) * 3.6) * exp(-pow(p.y * 22.0, 2.0)) * 0.9;
    float vv = exp(-abs(p.y) * 6.0) * exp(-pow(p.x * 22.0, 2.0)) * 0.55;
    float core = exp(-r * r * 60.0);
    v = h + vv + core;
    col = mix(uColor, uCore, clamp(core + h * 0.4, 0.0, 1.0));
  } else {
    float w = 0.018 + uAux * 0.0;
    v = exp(-pow((r - uAux) / w, 2.0)) * (1.0 - smoothstep(0.92, 1.0, r));
  }
  float a = clamp(v, 0.0, 1.0) * uAlpha;
  gl_FragColor = vec4(col * a, a);
  #include <colorspace_fragment>
}
`
export function createFlareMaterial(mode: 0 | 1 | 2, color = '#cfe3ff', core = '#ffffff') {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uMode: { value: mode },
      uColor: { value: new THREE.Color(color) },
      uCore: { value: new THREE.Color(core) },
      uAlpha: { value: 0 },
      uAux: { value: 0.5 },
    },
  })
}
