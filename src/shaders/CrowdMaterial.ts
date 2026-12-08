import * as THREE from 'three'

/**
 * Instanced crowd: one quad per walker, drawn entirely in the fragment shader. At full speed a walker is a light capsule
 * (a bright head dragging a tapering, swaying tail, our pale blue-violet); as time slows it settles into a dim glass
 * silhouette in the Other's violet with two small pill eyes that look past the Pet. Units are the prototype's canvas px.
 *
 * Instance attributes: iPos (world xy), iData (phase, scale, alive, size-in-world-per-canvas-px).
 */
const vert = /* glsl */ `
attribute vec2 iPos; attribute vec4 iData;
uniform vec2 uFlow; uniform vec2 uPerp; uniform float uFast;
varying vec2 vL; varying vec2 vS; varying vec4 vD;
void main(){
  float s = iData.y; float k = iData.w; // k: world px per canvas px
  float tail = (820.0 * s + 160.0) * k;
  float ahead = 90.0 * s * k;
  float half_ = (70.0 * s + 50.0) * k;
  float xl = mix(-tail, ahead, uv.x);
  float yl = (uv.y - 0.5) * 2.0 * half_;
  vec2 w = iPos + uFlow * xl + uPerp * yl;
  vL = vec2(xl, yl) / k;
  vS = (uFlow * xl + uPerp * yl) / k;
  vD = iData;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 0.0, 1.0);
}
`

const frag = /* glsl */ `
precision highp float;
varying vec2 vL; varying vec2 vS; varying vec4 vD;
uniform float uFast; uniform float uTime; uniform vec3 uBright; uniform vec3 uTailCol; uniform vec3 uDim; uniform vec3 uRim; uniform float uOpacity;
float ioc(float p){ p = clamp(p, 0.0, 1.0); return p < 0.5 ? 4.0*p*p*p : 1.0 - pow(-2.0*p + 2.0, 3.0) / 2.0; }
float pill(vec2 q, vec2 h){ vec2 d = abs(q) - (h - vec2(min(h.x, h.y))); return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - min(h.x, h.y); }
void main(){
  float s = vD.y; float ph = vD.x;
  float k = uFast; float slow = 1.0 - k;
  float r = mix(7.0, 27.0, ioc(slow * 1.15)) * s;
  float eyeA = clamp((slow - 0.45) / 0.4, 0.0, 1.0);
  float hs = 1.0 + 0.55 * k * k;
  float x = vL.x; float y = vL.y;
  vec3 col = vec3(0.0); float a = 0.0;
  // tail
  float L = 820.0 * s * ioc((k - 0.2) / 0.8);
  float ta = clamp((k - 0.2) / 0.25, 0.0, 1.0);
  if (L > r * 1.2 && ta > 0.0) {
    float d = -x - r * 0.9;
    float tt = d / max(1.0, L - r * 0.9);
    if (d > 0.0 && tt < 1.0) {
      float sw = sin(tt * 2.4 + ph - uTime * 2.2) * 30.0 * s * tt * (0.6 + 0.4 * k);
      float w = (1.2 + min(r * 1.6, 17.0 * s) * pow(1.0 - tt, 2.3)) * 0.5;
      float yy = y - sw;
      float ea = 1.0 - smoothstep(w - 0.9, w + 0.9, abs(yy));
      float g = tt < 0.45 ? mix(0.8, 0.45, tt / 0.45) : mix(0.5, 0.0, (tt - 0.45) / 0.55);
      float glow = exp(-pow(yy / (w * 3.2 + 3.0), 2.0)) * 0.18 * (1.0 - tt);
      float ta2 = (ea * g + glow) * ta;
      vec3 tc = mix(uBright, uTailCol, smoothstep(0.0, 0.7, tt));
      col += tc * ta2; a += ta2;
    }
  }
  // head: a bright ellipse at speed, a dim glass silhouette when slow
  vec2 hp = vec2(x / (r * hs), y * hs / r);
  float hd = length(hp);
  float body = 1.0 - smoothstep(0.96, 1.0, hd);
  float halo = exp(-pow(max(hd - 1.0, 0.0) * 1.6, 2.0)) * (1.0 - body) * mix(0.42, 0.22, slow);
  vec3 bright = mix(uBright, vec3(1.0), 1.0 - hd * 0.6) * 0.95;
  float rn = clamp(hd, 0.0, 1.0);
  vec3 glass = mix(uDim * 0.55, uDim, pow(rn, 2.0)) + uRim * pow(rn, 4.5) * 0.9;
  float dimK = smoothstep(0.12, 0.75, slow);
  vec3 hc = mix(bright, glass, dimK);
  float ha = body * mix(0.92, 0.62, dimK);
  col = col * (1.0 - body) + hc * ha + uRim * halo;
  a = clamp(a * (1.0 - body) + ha + halo, 0.0, 1.0);
  // eyes (screen-aligned, looking a little away from the Pet)
  if (eyeA > 0.02) {
    float ew = r * 0.21 * min(1.0, eyeA * 1.4); float eh = r * 0.48 * eyeA;
    float h = max(ew, eh);
    for (int i = 0; i < 2; i++) {
      float sx = i == 0 ? -0.27 : 0.27;
      vec2 e = vS - vec2(sx * r + 0.1 * r, 0.04 * r);
      float sd = pill(e, vec2(ew * 0.5, h * 0.5));
      float ey = (1.0 - smoothstep(-0.6, 0.6, sd)) * 0.7 * eyeA * body;
      col = mix(col, vec3(0.85, 0.84, 1.0), ey); a = max(a, ey * 0.95);
    }
  }
  a *= vD.z * uOpacity;
  gl_FragColor = vec4(col * a, a);
  #include <colorspace_fragment>
}
`

export function createCrowdMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    // the flow / perpendicular basis is mirrored (det -1): the quads face away from the camera without this
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uFlow: { value: new THREE.Vector2(0.62, -0.785) },
      uPerp: { value: new THREE.Vector2(-0.785, -0.62) },
      uFast: { value: 1 },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uBright: { value: new THREE.Color('#dbe6ff') },
      uTailCol: { value: new THREE.Color('#9d94ff') },
      uDim: { value: new THREE.Color('#2d2a5c') },
      uRim: { value: new THREE.Color('#7a70d6') },
    },
  })
}
