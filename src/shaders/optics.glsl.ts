/**
 * The shared optical GLSL chunk used by GlassOrb, Contour, Aura, the sprite light patch and the OpticalField.
 * Physically INFORMED (Schlick Fresnel, Snell refraction offset, Beer-Lambert, two-lobe scatter halo, inverse-square
 * softened proximity); artistic where stated. CPU mirrors live in src/engine/optics/math.ts (unit tested).
 *
 * Colour: the canvas runs colour management OFF (raw sRGB end to end). Light is therefore MIXED in linear space:
 * decode (srgb2lin) -> mix / add -> ONE tone curve (tone) -> encode (lin2srgb). Layer compositing of the original art
 * (premultiplied `over`) stays in display space exactly as before, so defaults render unchanged.
 */
export const OPTICS_UNIFORMS_GLSL = /* glsl */ `
uniform vec4 uRel;          // individual, shared, accent, intensity
uniform vec4 uRel2;         // absorb, otherPresence, coherence, heartbeat pulse
uniform vec3 uOwnLin;       // Pet's own colour (linear)
uniform vec3 uAccentLin;    // the other's colour (linear)
uniform vec4 uOptics;       // refract strength, env dim, reduced, quality
uniform sampler2D uBackdrop; uniform float uBackdropOn; uniform vec2 uBackdropView;
`

export const OPTICS_GLSL = /* glsl */ `
vec3 srgb2lin(vec3 c){ c = max(c, 0.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 lin2srgb(vec3 c){ c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
// the one tone curve: identity below the knee, exponential shoulder above (C1 continuous)
vec3 toneCurve(vec3 x){ const float k = 0.8; vec3 o = max(x - k, 0.0); return x - o + (1.0 - k) * (1.0 - exp(-o / (1.0 - k))); }
// light mixing in linear space (inputs / outputs are display sRGB)
vec3 lightMix(vec3 a, vec3 b, float t){ return lin2srgb(mix(srgb2lin(a), srgb2lin(b), clamp(t, 0.0, 1.0))); }
vec3 lightAdd(vec3 base, vec3 light, float k){ return lin2srgb(toneCurve(srgb2lin(base) + srgb2lin(light) * k)); }

float fresnelSchlick(float cosT, float f0){ float m = clamp(1.0 - cosT, 0.0, 1.0); float m2 = m * m; return f0 + (1.0 - f0) * m2 * m2 * m; }
// lateral shift of what is seen behind a slab (Snell): thickness * (tan(theta_i) - tan(theta_t)), bounded
float refractShift(float cosI, float ior, float thick){
  float sinI = sqrt(max(0.0, 1.0 - cosI * cosI));
  float sinT = sinI / ior;
  float tI = sinI / max(cosI, 0.05);
  float tT = sinT / sqrt(max(1.0 - sinT * sinT, 0.0025));
  return min(thick * (tI - tT), 2.0 * thick);
}
vec3 beerLambert(vec3 sigma, float thick){ return exp(-sigma * max(thick, 0.0)); }
// scattering-inspired halo: forward lobe + faint wide tail
float scatterHalo(float outD){ return exp(-outD * 4.2) + 0.1 * exp(-outD * 1.1) * (1.0 - smoothstep(0.0, 0.6, outD)); }
float inverseSquareSoft(float d, float soft){ float r = d / soft; return 1.0 / (1.0 + r * r); }

// the background the glass refracts (same framing as the OpticalField poster: cover 16:9, world px -> uv)
vec2 backdropUv(vec2 p){
  float va = uBackdropView.x / uBackdropView.y; float ta = 16.0 / 9.0;
  vec2 q = p / uBackdropView;
  return (va > ta ? vec2(q.x, q.y * ta / va) : vec2(q.x * va / ta, q.y)) + 0.5;
}

// the Pet's faint inner gradient (the only thing left in Darkness): its own colour, lit from the centre
vec4 faintInner(float inD, float cover){
  float depth = clamp(inD / 0.6, 0.0, 1.0);
  float a = cover * (0.07 + 0.2 * pow(depth, 0.9));
  vec3 c = lin2srgb(uOwnLin * (0.55 + 0.45 * depth));
  return vec4(c * a, a);
}
`
