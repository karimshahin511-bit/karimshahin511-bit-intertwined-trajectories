import * as THREE from 'three'

/**
 * Glass material for an arbitrary closed contour (port of GlassOrbMaterial). The mesh is a triangulated contour:
 * a centre vertex, an inner ring, the outline and an outer halo ring. `aRn` is the edge-distance coordinate
 * (0 centre, 1 on the outline, >1 in the halo) interpolated across the triangles, so the fresnel rim, the inner
 * gradient and the specular arc follow the outline of ANY shape. `aP` is the position in rest radii (y up).
 */
const vert = /* glsl */ `
attribute float aRn; attribute vec2 aP;
varying float vRn; varying vec2 vP;
void main(){ vRn = aRn; vP = aP; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

const frag = /* glsl */ `
precision highp float;
varying float vRn; varying vec2 vP;
uniform vec3 uTint; uniform vec3 uRim; uniform vec3 uHalo;
uniform float uHaloAmount; uniform float uOpacity; uniform float uTime; uniform float uMotion; uniform vec2 uLight;
void main(){
  float rn = vRn;
  float inside = 1.0 - smoothstep(0.985, 1.0, rn);
  float rr = clamp(rn, 0.0, 1.0);
  vec2 p = vP;
  vec2 light = normalize(uLight);
  float lit = dot(normalize(p + 1e-5), light) * 0.5 + 0.5;
  vec3 inner = mix(vec3(0.045, 0.055, 0.075), uTint, pow(rr, 2.2) * (0.35 + 0.65 * lit));
  float fres = pow(rr, 5.0);
  vec3 col = inner + uRim * fres * (0.35 + 0.5 * lit);
  // specular arcs hug the outline on the lit side
  float ang = atan(p.y, p.x);
  float arc = smoothstep(0.05, 0.0, abs(rr - 0.86)) * smoothstep(0.9, 2.2, ang) * smoothstep(3.2, 2.4, ang);
  col += vec3(0.85, 0.92, 1.0) * arc * 0.55;
  float arc2 = smoothstep(0.04, 0.0, abs(rr - 0.9)) * smoothstep(-0.2, 0.3, ang) * smoothstep(1.2, 0.7, ang);
  col += vec3(0.85, 0.92, 1.0) * arc2 * 0.22;
  float blob = exp(-pow(length(p - vec2(-0.2, 0.26) * 1.0) * 2.6, 2.0));
  col += vec3(0.8, 0.88, 1.0) * blob * 0.16;
  float edge = smoothstep(0.965, 1.0, rn) * inside;
  col = mix(col, vec3(0.0), edge * 0.7);
  // halo outside the outline: falls off with the distance past it
  float out_ = max(0.0, rn - 1.0);
  float halo = exp(-pow(out_ * 3.4, 2.0)) * uHaloAmount * (1.0 - inside) * smoothstep(1.6, 1.0, rn);
  halo *= 1.0 + 0.04 * sin(uTime * 1.57) * uMotion;
  vec3 outCol = col * inside + uHalo * halo;
  float a = clamp(inside + halo * 0.55, 0.0, 1.0) * uOpacity;
  gl_FragColor = vec4(outCol, a);
  #include <colorspace_fragment>
}
`

export function createContourMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    uniforms: {
      uTint: { value: new THREE.Color('#a9c7e8') },
      uRim: { value: new THREE.Color('#bcd3ee') },
      uHalo: { value: new THREE.Color('#a9c7e8') },
      uHaloAmount: { value: 0.3 },
      uOpacity: { value: 1 },
      uTime: { value: 0 },
      uMotion: { value: 1 },
      uLight: { value: new THREE.Vector2(-0.55, 0.65) },
    },
  })
}

/** Eye: a glowing pill (separate mesh, rides the shape). Quad covers (2 * w, 2 * h); the pill is w x h in the middle. */
const eyeVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
const eyeFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec3 uColor; uniform float uOpacity; uniform vec2 uHalf; uniform float uAspectGlow;
void main(){
  // uv 0..1 over a quad that is 2x the pill in both axes
  vec2 q = (vUv - 0.5) * 2.0 * uHalf * 2.0;
  vec2 b = uHalf - vec2(min(uHalf.x, uHalf.y));
  vec2 d = abs(q) - b;
  float sdf = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - min(uHalf.x, uHalf.y);
  float px = fwidth(sdf) + 1e-4;
  float body = 1.0 - smoothstep(-px, px, sdf);
  float glow = exp(-max(sdf, 0.0) / (min(uHalf.x, uHalf.y) * 1.6)) * 0.22 * uAspectGlow;
  vec2 e = abs(q) / (2.0 * uHalf);
  glow *= 1.0 - smoothstep(0.35, 0.98, max(e.x, e.y));
  float a = clamp(body + glow, 0.0, 1.0) * uOpacity;
  vec3 c = mix(uColor, vec3(1.0), body * 0.35);
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}
`
export function createEyeMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: eyeVert,
    fragmentShader: eyeFrag,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    uniforms: {
      uColor: { value: new THREE.Color('#f4f8ff') },
      uOpacity: { value: 1 },
      uHalf: { value: new THREE.Vector2(0.5, 1) },
      uAspectGlow: { value: 1 },
    },
  })
}
