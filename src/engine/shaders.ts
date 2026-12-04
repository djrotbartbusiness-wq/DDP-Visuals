export const FULLSCREEN_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

export const BACKGROUND_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform float u_angle;
uniform float u_grain;
uniform float u_vignette;
uniform float u_time;
uniform float u_canvasAspect;
uniform sampler2D u_tex;
uniform float u_useTex;
uniform float u_texAspect;
uniform float u_imageOpacity;
uniform vec2 u_bgOffset;
uniform float u_bgZoom;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = v_uv;
  vec2 p = uv - 0.5;
  float ang = radians(u_angle);
  vec2 dir = vec2(cos(ang), sin(ang));
  float g = clamp(dot(p, dir) + 0.5, 0.0, 1.0);
  vec3 col = mix(u_c1, u_c2, smoothstep(0.0, 1.0, g));
  float r = length(p * vec2(u_canvasAspect * 0.8, 1.0));
  col = mix(col, u_c3, smoothstep(0.78, 0.0, r) * 0.48);
  float flare = smoothstep(0.42, 0.0, length(p - vec2(-0.24, 0.2)));
  col += u_c3 * 0.12 * flare;

  if (u_useTex > 0.5) {
    vec2 tuv = uv - 0.5;
    tuv /= max(u_bgZoom, 0.2);
    tuv += 0.5;
    tuv += u_bgOffset * 0.01;
    if (u_texAspect > u_canvasAspect) {
      float s = u_canvasAspect / u_texAspect;
      tuv.x = 0.5 + (tuv.x - 0.5) * s;
    } else {
      float s = u_texAspect / u_canvasAspect;
      tuv.y = 0.5 + (tuv.y - 0.5) * s;
    }
    vec4 tex = texture(u_tex, tuv);
    col = mix(col, tex.rgb, tex.a * u_imageOpacity);
  }

  float n = hash21(uv * vec2(1280.0, 720.0) + u_time * 37.0);
  col += (n - 0.5) * u_grain;

  float vig = smoothstep(0.24, 0.95, length(p * vec2(u_canvasAspect * 0.55, 0.8)) * 1.3);
  col *= 1.0 - u_vignette * vig;

  outColor = vec4(max(col, 0.0), 1.0);
}`;

export const QUAD_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
uniform vec2 u_center;
uniform vec2 u_size;
uniform float u_rot;
uniform vec2 u_ndcScale;
out vec2 v_local;
void main() {
  vec2 local = a_pos * u_size;
  float a = u_rot;
  float c = cos(a);
  float s = sin(a);
  vec2 pos = u_center + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  gl_Position = vec4(pos * u_ndcScale, 0.0, 1.0);
  v_local = local;
}`;

export const QUAD_FS = `#version 300 es
precision highp float;
in vec2 v_local;
out vec4 outColor;
uniform int u_shape;
uniform vec2 u_halfSize;
uniform float u_thickness;
uniform sampler2D u_tex;
uniform float u_useTex;
uniform float u_maskCircle;
uniform int u_maskShape;    // 0 none, 1 circle, 2 rect, 3 rounded, 4 diamond
uniform float u_maskSoftness;
uniform float u_maskRadius;
uniform vec3 u_col1;
uniform vec3 u_col2;
uniform vec3 u_glowColor;
uniform vec3 u_tint;
uniform float u_tintAmt;
uniform float u_alpha;
uniform float u_glow;
uniform float u_hue;
uniform float u_glowOnly;
uniform float u_glowRadius;

vec3 hueShift(vec3 c, float h) {
  const vec3 k = vec3(0.57735);
  float a = cos(h);
  return c * a + cross(k, c) * sin(h) + k * dot(k, c) * (1.0 - a);
}

float shapeDistance(vec2 p) {
  if (u_shape == 1) return length(p) - u_halfSize.x;
  if (u_shape == 2) return abs(length(p) - u_halfSize.x) - u_thickness * 0.5;
  vec2 d = abs(p) - u_halfSize;
  return max(d.x, d.y);
}

float maskSdf(vec2 p, int mshape) {
  if (mshape == 1) return length(p) - min(u_halfSize.x, u_halfSize.y);
  if (mshape == 3) {
    float r = min(min(u_halfSize.x, u_halfSize.y) * clamp(u_maskRadius, 0.0, 1.0), min(u_halfSize.x, u_halfSize.y));
    vec2 q = abs(p) - u_halfSize + vec2(r);
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
  if (mshape == 4) {
    vec2 hs = max(u_halfSize, vec2(1.0));
    return (abs(p.x) / hs.x + abs(p.y) / hs.y - 1.0) * min(hs.x, hs.y) * 0.7071;
  }
  // rect / none-as-full
  vec2 dd = abs(p) - u_halfSize;
  return max(dd.x, dd.y);
}

void main() {
  float d = shapeDistance(v_local);
  float aa = 1.2;
  float core = 1.0 - smoothstep(-aa, aa, d);

  vec3 base = mix(u_col1, u_col2, clamp((v_local.y / max(u_halfSize.y, 1.0) + 1.0) * 0.5, 0.0, 1.0));
  base = hueShift(base, u_hue);
  float alpha = 1.0;

  int mshape = u_maskShape;
  if (u_useTex > 0.5 && mshape == 0 && u_maskCircle > 0.5) mshape = 1; // legacy

  if (u_useTex > 0.5) {
    vec2 uv = (v_local / max(u_halfSize, vec2(1.0))) * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
    vec4 tex = texture(u_tex, uv);
    vec3 tinted = mix(tex.rgb, u_tint, u_tintAmt);
    base = hueShift(tinted, u_hue);
    alpha = tex.a;
    if (mshape > 0) {
      float md = maskSdf(v_local, mshape);
      float soft = max(0.6, u_maskSoftness * min(u_halfSize.x, u_halfSize.y));
      alpha *= 1.0 - smoothstep(-soft, soft, md);
      d = md; // glow follows mask
    } else {
      d = shapeDistance(v_local);
    }
    core = 1.0;
  }

  if (u_glowOnly > 0.5) {
    float gd = (u_maskShape > 0) ? maskSdf(v_local, u_maskShape) : d;
    float dist = max(gd, 0.0);
    float r = max(u_glowRadius, 0.5);
    float g = exp(-dist / (r * 0.35)) * (1.0 - smoothstep(r * 0.45, r * 1.4, dist));
    float ga = 1.0;
    if (u_useTex > 0.5) {
      vec2 uv = (v_local / max(u_halfSize, vec2(1.0))) * 0.5 + 0.5;
      if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
        ga = texture(u_tex, uv).a;
      } else {
        ga = 0.0;
      }
      if (u_maskShape > 0) {
        float soft = max(0.6, u_maskSoftness * min(u_halfSize.x, u_halfSize.y));
        ga *= 1.0 - smoothstep(-soft, soft, gd);
      }
      // for no-mask images, glow should follow image alpha, not rect
      if (u_maskShape == 0) {
        g *= ga;
        gd = (1.0 - ga) * 20.0;
      }
    }
    outColor = vec4(u_glowColor * g * u_glow * 1.9 * u_alpha, 1.0);
    return;
  }

  float outA = core * alpha * u_alpha;
  outColor = vec4(base * outA, outA);
}`;;

export const RING_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
uniform vec2 u_center;
uniform float u_size;
uniform float u_rot;
uniform vec2 u_ndcScale;
out vec2 v_local;
void main() {
  vec2 local = a_pos * u_size;
  float a = u_rot;
  float c = cos(a);
  float s = sin(a);
  vec2 pos = u_center + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  gl_Position = vec4(pos * u_ndcScale, 0.0, 1.0);
  v_local = local;
}`;

export const RING_FS = `#version 300 es
precision highp float;
in vec2 v_local;
out vec4 outColor;
uniform float u_radius;
uniform float u_maxLength;
uniform float u_baseLength;
uniform float u_barFill;
uniform float u_glow;
uniform float u_alpha;
uniform float u_hue;
uniform float u_intensity;
uniform float u_ringRot;
uniform int u_count;
uniform int u_mode;
uniform int u_reverse;
uniform int u_fill;
uniform vec3 u_col1;
uniform vec3 u_col2;
uniform vec3 u_glowColor;
uniform float u_spectrum[64];

vec3 hueShift(vec3 c, float h) {
  const vec3 k = vec3(0.57735);
  float a = cos(h);
  return c * a + cross(k, c) * sin(h) + k * dot(k, c) * (1.0 - a);
}

void main() {
  const float TAU = 6.28318530718;
  vec2 p = v_local;
  float r = length(p);
  float outerLimit = u_radius + u_baseLength + u_maxLength * 2.0;
  if (r > outerLimit + 50.0) discard;

  float ang = atan(p.y, p.x) + u_ringRot;
  float t = fract(ang / TAU + 1.0);
  // Mirror around the circle for a seamless, continuous spectrum
  float tMirror = 1.0 - abs(t * 2.0 - 1.0);
  float idxF = t * float(u_count);
  float idx = floor(idxF);
  float frac = fract(idxF);

  float bidx = tMirror * 63.0;
  int wb0 = int(floor(bidx));
  int wb1 = min(wb0 + 1, 63);
  float val = mix(u_spectrum[wb0], u_spectrum[wb1], fract(bidx));
  val = clamp(val * u_intensity, 0.0, 1.8);
  float len = u_baseLength + val * u_maxLength;

  float gap = clamp(u_barFill, 0.08, 1.0);
  float m = 0.5 - gap * 0.5;
  float barMask = smoothstep(m - 0.03, m + 0.03, frac) * (1.0 - smoothstep(1.0 - m - 0.03, 1.0 - m + 0.03, frac));
  if (u_mode == 1) barMask = 1.0;
  if (u_fill == 1) barMask = 1.0;

  float inner = u_radius;
  float outer = u_radius + len;
  float aa = 1.6;
  float radial = smoothstep(inner - aa, inner + aa, r) * (1.0 - smoothstep(outer - aa, outer + aa, r));
  float core = radial * barMask;
  float glow = 0.0;
  glow += exp(-abs(r - outer) / max(7.0, u_radius * 0.05)) * barMask;
  glow += exp(-abs(r - inner) / max(9.0, u_radius * 0.04)) * barMask * 0.32;
  glow *= u_glow;

  if (u_mode == 1) {
    float line = exp(-pow((r - outer) / 2.2, 2.0));
    core = line;
    glow = exp(-pow((r - outer) / 14.0, 2.0)) * 0.9 * u_glow;
  } else if (u_mode == 2) {
    float dotR = 3.4 + val * 3.6;
    float arc = (frac - 0.5) * TAU * max(r, 1.0) / float(u_count);
    float dd = length(vec2(r - (outer + 9.0), arc));
    core = 1.0 - smoothstep(dotR - 1.0, dotR + 1.4, dd);
    glow = exp(-dd / max(dotR, 1.0)) * 0.9 * u_glow;
  }

  float grad = clamp(len / max(u_maxLength, 1.0), 0.0, 1.0);
  vec3 col = mix(u_col1, u_col2, grad);
  col = hueShift(col, u_hue);
  float light = core + glow * 0.55;
  vec3 finalCol = col * core + u_glowColor * glow * 0.7;
  finalCol *= u_alpha;
  float a = clamp(light * u_alpha, 0.0, 1.0);
  outColor = vec4(finalCol, a);
}`;

export const BARS_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
uniform vec2 u_center;
uniform vec2 u_size;
uniform float u_rot;
uniform vec2 u_ndcScale;
out vec2 v_local;
void main() {
  vec2 local = a_pos * u_size;
  float a = u_rot;
  float c = cos(a);
  float s = sin(a);
  vec2 pos = u_center + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  gl_Position = vec4(pos * u_ndcScale, 0.0, 1.0);
  v_local = local;
}`;

export const BARS_FS = `#version 300 es
precision highp float;
in vec2 v_local;
out vec4 outColor;
uniform vec2 u_halfSize;
uniform float u_barGap;
uniform int u_anchor;
uniform int u_mirror;
uniform int u_count;
uniform float u_glow;
uniform float u_alpha;
uniform float u_hue;
uniform float u_intensity;
uniform vec3 u_col1;
uniform vec3 u_col2;
uniform vec3 u_glowColor;
uniform float u_spectrum[64];

vec3 hueShift(vec3 c, float h) {
  const vec3 k = vec3(0.57735);
  float a = cos(h);
  return c * a + cross(k, c) * sin(h) + k * dot(k, c) * (1.0 - a);
}

void main() {
  vec2 p = v_local;
  if (abs(p.x) > u_halfSize.x + 4.0 || abs(p.y) > u_halfSize.y + 40.0) discard;
  float x01 = (p.x + u_halfSize.x) / (2.0 * max(u_halfSize.x, 1.0));
  float idxF = x01 * float(u_count);
  float idx = floor(idxF);
  float frac = fract(idxF);
  float band = mod(idx, 64.0);
  float val = clamp(u_spectrum[int(band)] * u_intensity, 0.0, 1.8);

  float gap = clamp(u_barGap, 0.02, 0.9);
  float m = 0.5 - (1.0 - gap) * 0.5;
  float mask = smoothstep(m - 0.035, m + 0.035, frac) * (1.0 - smoothstep(1.0 - m - 0.035, 1.0 - m + 0.035, frac));

  float height = u_halfSize.y * 2.0 * (0.055 + val * 0.95);
  float y = 0.0;
  float core = 0.0;
  float glow = 0.0;
  float t = 0.0;

  if (u_anchor == 0) {
    float top = u_halfSize.y - height;
    core = step(top, p.y) * step(p.y, u_halfSize.y);
    y = top;
    t = clamp((p.y - top) / max(height, 1.0), 0.0, 1.0);
    glow = exp(-max(top - p.y, 0.0) / 13.0) * step(p.y, top + 4.0);
  } else if (u_anchor == 1) {
    float bottom = -u_halfSize.y + height;
    core = step(-u_halfSize.y, p.y) * step(p.y, bottom);
    y = bottom;
    t = clamp((bottom - p.y) / max(height, 1.0), 0.0, 1.0);
    glow = exp(-max(p.y - bottom, 0.0) / 13.0) * step(bottom - 4.0, p.y);
  } else {
    float halfH = height * 0.5;
    core = step(-halfH, p.y) * step(p.y, halfH);
    t = clamp((p.y + halfH) / max(height, 1.0), 0.0, 1.0);
    glow = exp(-max(abs(p.y) - halfH, 0.0) / 13.0);
  }
  if (u_mirror == 1) {
    float halfH = height * 0.5;
    core = max(core, step(-halfH, p.y) * step(p.y, halfH));
  }

  core *= mask;
  glow *= mask * u_glow;
  vec3 col = mix(u_col1, u_col2, t);
  col = hueShift(col, u_hue);
  vec3 finalCol = col * core * 1.25 + u_glowColor * glow * 0.55;
  finalCol *= u_alpha;
  outColor = vec4(finalCol, clamp((core + glow * 0.5) * u_alpha, 0.0, 1.0));
}`;

export const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location = 0) in float a_seed;
uniform vec2 u_center;
uniform vec2 u_ndcScale;
uniform float u_time;
uniform float u_speed;
uniform float u_spread;
uniform float u_size;
uniform float u_scalePx;
uniform float u_designH;
uniform float u_twinkle;
uniform float u_intensity;
uniform float u_alpha;
uniform int u_mode;
uniform float u_dir;
uniform float u_dirRand;
uniform float u_tail;
uniform float u_beat;
uniform float u_beatReact;
out float v_alpha;
out float v_mix;
out float v_twinkle;
out vec2 v_dir;
out float v_tail;
void main() {
  float seed = a_seed;
  vec2 offset = vec2(0.0);
  float sizePx = 1.0;
  float alpha = 1.0;
  float twinkle = 1.0;
  float randAng = (fract(seed * 17.3) - 0.5) * 6.2831853 * u_dirRand;
  vec2 dir = vec2(cos(u_dir + randAng), sin(u_dir + randAng));
  float beatBoost = 1.0 + u_beat * u_beatReact * 1.2;

  if (u_mode == 0) {
    float phase = fract(seed * 7.31 + u_time * u_speed * 0.11 + seed * 0.03);
    float z = mix(5.2, 0.34, pow(phase, 1.7));
    float ang = seed * 6.2831853 + u_time * u_speed * 0.1 * (0.4 + seed * 1.2);
    float rad = mix(0.08, 1.0, fract(seed * 13.7));
    offset = vec2(cos(ang), sin(ang) * 0.68) * rad * u_spread * u_designH * 0.35 / z;
    offset += dir * (phase * 120.0 * u_speed * (0.3 + seed));
    sizePx = clamp(u_size * (1.0 / z) * u_scalePx * (0.65 + fract(seed * 7.7) * 0.9) * beatBoost, 1.0, 72.0);
    alpha = smoothstep(0.0, 0.14, phase) * (1.0 - smoothstep(0.9, 1.0, phase));
    alpha *= smoothstep(6.0, 0.8, z);
    twinkle = 0.6 + 0.4 * sin(u_time * (1.5 + seed * 9.0) + seed * 40.0);
  } else {
    float px = (fract(seed * 91.7) - 0.5) * 2.0 * u_spread * u_designH * 0.42;
    float py = (fract(seed * 57.3) - 0.5) * 2.0 * u_spread * u_designH * 0.28;
    offset = vec2(px, py);
    offset += dir * sin(u_time * (0.25 + seed * 0.35) * u_speed + seed * 20.0) * 38.0 * u_speed;
    offset.x += sin(u_time * (0.14 + seed * 0.2) + seed * 20.0) * 14.0;
    offset.y += cos(u_time * (0.11 + seed * 0.16) + seed * 37.0) * 22.0;
    sizePx = clamp(u_size * u_scalePx * (0.5 + seed * 0.9) * beatBoost, 1.0, 56.0);
    alpha = 0.3 + 0.7 * (0.5 + 0.5 * sin(u_time * (0.7 + seed * 1.4) + seed * 60.0));
    twinkle = 0.55 + 0.45 * u_twinkle;
  }

  alpha *= u_alpha * clamp(u_intensity, 0.2, 2.4);
  v_alpha = clamp(alpha, 0.0, 1.0);
  v_mix = fract(seed * 3.7);
  v_twinkle = mix(1.0, twinkle, u_twinkle);
  v_dir = dir;
  v_tail = u_tail;
  vec2 world = u_center + offset;
  gl_Position = vec4(world * u_ndcScale, 0.0, 1.0);
  gl_PointSize = sizePx * (1.0 + u_tail * 0.8);
}`;

export const PARTICLE_FS = `#version 300 es
precision highp float;
in float v_alpha;
in float v_mix;
in float v_twinkle;
in vec2 v_dir;
in float v_tail;
out vec4 outColor;
uniform vec3 u_color1;
uniform vec3 u_color2;
uniform float u_glow;
uniform float u_hue;
uniform float u_beat;
uniform float u_beatHue;
uniform sampler2D u_image;
uniform int u_useImage;
vec3 hueShift(vec3 c, float h) {
  const vec3 k = vec3(0.57735);
  float a = cos(h);
  return c * a + cross(k, c) * sin(h) + k * dot(k, c) * (1.0 - a);
}
void main() {
  vec2 pc = gl_PointCoord - 0.5;
  // tail stretch along direction
  float tail = v_tail * 1.8;
  vec2 nd = normalize(v_dir + vec2(0.0001));
  float along = dot(pc, nd);
  float perp = dot(pc, vec2(-nd.y, nd.x));
  float stretch = 1.0 + tail * 1.5;
  vec2 q = vec2(perp, along / stretch);
  float d = length(q) * 2.0;
  float core = pow(max(1.0 - d, 0.0), 2.2);
  float glow = exp(-d * 3.0) * u_glow;
  vec3 baseCol = hueShift(mix(u_color1, u_color2, v_mix), u_hue + u_beat * u_beatHue * 1.5);
  float light = (core * 1.2 + glow * 0.55) * v_alpha * v_twinkle;
  vec4 col = vec4(baseCol * light * 1.5, clamp(light, 0.0, 1.0));
  if (u_useImage == 1) {
    vec4 tex = texture(u_image, gl_PointCoord);
    col.rgb = mix(col.rgb, tex.rgb * (0.8 + light), 0.75);
    col.a *= tex.a;
  }
  outColor = col;
}`;

export const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_tex;
uniform float u_threshold;
void main() {
  vec3 c = texture(u_tex, v_uv).rgb;
  float l = max(max(c.r, c.g), c.b);
  float knee = smoothstep(u_threshold, u_threshold + 0.22, l);
  outColor = vec4(c * knee, 1.0);
}`;

export const BLUR_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_tex;
uniform vec2 u_texel;
uniform vec2 u_dir;
void main() {
  vec2 off = u_texel * u_dir;
  vec3 c = texture(u_tex, v_uv).rgb * 0.2270270270;
  c += texture(u_tex, v_uv + off * 1.3846153846).rgb * 0.3162162162;
  c += texture(u_tex, v_uv - off * 1.3846153846).rgb * 0.3162162162;
  c += texture(u_tex, v_uv + off * 3.2307692308).rgb * 0.0702702703;
  c += texture(u_tex, v_uv - off * 3.2307692308).rgb * 0.0702702703;
  outColor = vec4(c, 1.0);
}`;

export const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_scene;
uniform sampler2D u_bloom;
uniform float u_strength;
uniform float u_grain;
uniform float u_vignette;
uniform float u_time;
uniform float u_aspect;
uniform float u_chroma;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = v_uv;
  vec2 p = uv - 0.5;
  float dist = length(p);
  vec2 ca = normalize(p + 0.0001) * u_chroma * dist;
  vec3 scene;
  scene.r = texture(u_scene, uv + ca).r;
  scene.g = texture(u_scene, uv).g;
  scene.b = texture(u_scene, uv - ca).b;
  vec3 bloom = texture(u_bloom, uv).rgb;
  vec3 col = scene + bloom * u_strength;

  col = 1.0 - exp(-col * 1.12);

  float grain = hash21(uv * vec2(1920.0, 1080.0) + fract(u_time) * 90.0);
  col += (grain - 0.5) * u_grain;

  float vig = smoothstep(0.28, 0.92, length(p * vec2(u_aspect * 0.6, 0.78)) * 1.25);
  col *= 1.0 - u_vignette * 0.4 * vig;

  outColor = vec4(max(col, 0.0), 1.0);
}`;
