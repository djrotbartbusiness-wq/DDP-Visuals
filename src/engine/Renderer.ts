import type {
  ImageLayer,
  Layer,
  ParticlesLayer,
  Project,
  ShapeLayer,
  SpectrumBarsLayer,
  SpectrumRingLayer,
  TextLayer,
  AudioFrameData,
  Behavior,
} from '../types';
import {
  BACKGROUND_FS,
  BARS_FS,
  BARS_VS,
  BLUR_FS,
  BRIGHT_FS,
  COMPOSITE_FS,
  FULLSCREEN_VS,
  PARTICLE_FS,
  PARTICLE_VS,
  QUAD_FS,
  QUAD_VS,
  RING_FS,
  RING_VS,
} from './shaders';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

type Program = {
  program: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
};

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

function hexToRgb(hex: string): [number, number, number] {
  let h = (hex || '#ffffff').replace('#', '').trim();
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const num = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(num)) return [1, 1, 1];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  switch (i % 6) {
    case 0:
      return [v, t, p];
    case 1:
      return [q, v, p];
    case 2:
      return [p, v, t];
    case 3:
      return [p, q, v];
    case 4:
      return [t, p, v];
    default:
      return [v, p, q];
  }
}

interface TextTexture {
  tex: WebGLTexture;
  width: number;
  height: number;
  canvasW: number;
  canvasH: number;
}

interface ImageTexture {
  tex: WebGLTexture | null;
  width: number;
  height: number;
  ready: boolean;
}

interface Mod {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  glow: number;
  intensity: number;
  hue: number;
}

interface RenderOptions {
  watermark?: boolean;
  bloomDivisor?: number;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class VisualRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  private programs: Record<string, Program> = {};
  private quadBuf: WebGLBuffer;
  private particleBuf: WebGLBuffer;
  private quadVao: WebGLVertexArrayObject;
  private particleVao: WebGLVertexArrayObject;
  private particleCount = 24000;

  pixelWidth = 1;
  pixelHeight = 1;

  private sceneTex: WebGLTexture | null = null;
  private sceneFbo: WebGLFramebuffer | null = null;
  private bloomA: WebGLTexture | null = null;
  private bloomB: WebGLTexture | null = null;
  private bloomFboA: WebGLFramebuffer | null = null;
  private bloomFboB: WebGLFramebuffer | null = null;
  private bloomW = 1;
  private bloomH = 1;

  private imageCache = new Map<string, ImageTexture>();
  private textCache = new Map<string, TextTexture>();
  private smoothState = new Map<string, number>();
  private lastProjectId = '';
  private lastFrameTime = 0;
  private lastRenderTime = 0;
  private pxPerDesign = 1;
  private visW = 1;
  private visH = 1;
  private ndcScale: [number, number] = [1, 1];
  private disposed = false;
  private textScale = 2.6;
  private turbo = false;
  private shakeX = 0;
  private shakeY = 0;

  constructor(canvas: HTMLCanvasElement, opts: { preserveDrawingBuffer?: boolean } = {}) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: !!opts.preserveDrawingBuffer,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;

    const quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    this.quadBuf = quad;

    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.quadVao = vao;

    const seeds = new Float32Array(this.particleCount);
    const rand = mulberry32(1337);
    for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
    const pbuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, pbuf);
    gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
    this.particleBuf = pbuf;

    const pvao = gl.createVertexArray()!;
    gl.bindVertexArray(pvao);
    gl.bindBuffer(gl.ARRAY_BUFFER, pbuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.particleVao = pvao;

    this.programs.background = this.makeProgram(FULLSCREEN_VS, BACKGROUND_FS, [
      'u_c1', 'u_c2', 'u_c3', 'u_angle', 'u_grain', 'u_vignette', 'u_time',
      'u_canvasAspect', 'u_tex', 'u_useTex', 'u_texAspect', 'u_imageOpacity', 'u_bgOffset', 'u_bgZoom',
    ]);
    this.programs.quad = this.makeProgram(QUAD_VS, QUAD_FS, [
      'u_center', 'u_size', 'u_rot', 'u_ndcScale', 'u_shape', 'u_halfSize', 'u_thickness', 'u_tex',
      'u_useTex', 'u_maskCircle', 'u_maskShape', 'u_maskSoftness', 'u_maskRadius',
      'u_col1', 'u_col2', 'u_glowColor', 'u_tint', 'u_tintAmt',
      'u_alpha', 'u_glow', 'u_hue', 'u_glowOnly', 'u_glowRadius',
    ]);
    this.programs.ring = this.makeProgram(RING_VS, RING_FS, [
      'u_center', 'u_size', 'u_rot', 'u_ndcScale', 'u_radius', 'u_maxLength', 'u_baseLength',
      'u_barFill', 'u_glow', 'u_alpha', 'u_hue', 'u_intensity', 'u_ringRot', 'u_count', 'u_mode',
      'u_reverse', 'u_fill', 'u_col1', 'u_col2', 'u_glowColor', 'u_spectrum',
    ]);
    this.programs.bars = this.makeProgram(BARS_VS, BARS_FS, [
      'u_center', 'u_size', 'u_rot', 'u_ndcScale', 'u_halfSize', 'u_barGap', 'u_anchor', 'u_mirror',
      'u_count', 'u_glow', 'u_alpha', 'u_hue', 'u_intensity', 'u_col1', 'u_col2', 'u_glowColor',
      'u_spectrum',
    ]);
    this.programs.particles = this.makeProgram(PARTICLE_VS, PARTICLE_FS, [
      'u_center', 'u_ndcScale', 'u_time', 'u_speed', 'u_spread', 'u_size', 'u_scalePx', 'u_designH',
      'u_twinkle', 'u_intensity', 'u_alpha', 'u_mode', 'u_color1', 'u_color2', 'u_glow', 'u_hue',
      'u_dir', 'u_dirRand', 'u_tail', 'u_beat', 'u_beatReact', 'u_beatHue', 'u_image', 'u_useImage',
    ]);
    this.programs.bright = this.makeProgram(FULLSCREEN_VS, BRIGHT_FS, ['u_tex', 'u_threshold']);
    this.programs.blur = this.makeProgram(FULLSCREEN_VS, BLUR_FS, ['u_tex', 'u_texel', 'u_dir']);
    this.programs.composite = this.makeProgram(FULLSCREEN_VS, COMPOSITE_FS, [
      'u_scene', 'u_bloom', 'u_strength', 'u_grain', 'u_vignette', 'u_time', 'u_aspect', 'u_chroma',
    ]);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
  }

  setTurbo(value: boolean) {
    this.turbo = value;
    this.destroyTargets();
  }

  setTextScale(value: number) {
    this.textScale = value;
  }

  setSize(width: number, height: number) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    if (this.pixelWidth !== w || this.pixelHeight !== h) {
      this.pixelWidth = w;
      this.pixelHeight = h;
      this.destroyTargets();
    }
  }

  private makeProgram(vsSource: string, fsSource: string, uniforms: string[]): Program {
    const gl = this.gl;
    const vs = this.compile(gl.VERTEX_SHADER, vsSource);
    const fs = this.compile(gl.FRAGMENT_SHADER, fsSource);
    const program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Shader link failed: ${gl.getProgramInfoLog(program)}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    const u: Record<string, WebGLUniformLocation | null> = {};
    for (const name of uniforms) u[name] = gl.getUniformLocation(program, name);
    return { program, u };
  }

  private compile(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`Shader compile failed: ${gl.getShaderInfoLog(shader)}`);
    }
    return shader;
  }

  private destroyTargets() {
    const gl = this.gl;
    if (this.sceneTex) gl.deleteTexture(this.sceneTex);
    if (this.sceneFbo) gl.deleteFramebuffer(this.sceneFbo);
    if (this.bloomA) gl.deleteTexture(this.bloomA);
    if (this.bloomB) gl.deleteTexture(this.bloomB);
    if (this.bloomFboA) gl.deleteFramebuffer(this.bloomFboA);
    if (this.bloomFboB) gl.deleteFramebuffer(this.bloomFboB);
    this.sceneTex = null;
    this.sceneFbo = null;
    this.bloomA = null;
    this.bloomB = null;
    this.bloomFboA = null;
    this.bloomFboB = null;
  }

  private ensureTargets() {
    const gl = this.gl;
    const w = this.pixelWidth;
    const h = this.pixelHeight;
    if (this.sceneFbo && this.bloomFboA) return;
    const makeTex = (tw: number, th: number): WebGLTexture => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };
    const makeFbo = (tex: WebGLTexture): WebGLFramebuffer => {
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        console.warn('Framebuffer incomplete', status);
      }
      return fbo;
    };
    this.sceneTex = makeTex(w, h);
    this.sceneFbo = makeFbo(this.sceneTex);
    const div = this.turbo ? 4 : 2;
    this.bloomW = Math.max(2, Math.floor(w / div));
    this.bloomH = Math.max(2, Math.floor(h / div));
    this.bloomA = makeTex(this.bloomW, this.bloomH);
    this.bloomB = makeTex(this.bloomW, this.bloomH);
    this.bloomFboA = makeFbo(this.bloomA);
    this.bloomFboB = makeFbo(this.bloomB);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private updateProjection(project: Project) {
    const ca = this.pixelWidth / this.pixelHeight;
    const da = project.designWidth / project.designHeight;
    let visW: number;
    let visH: number;
    if (ca >= da) {
      visW = project.designWidth;
      visH = project.designWidth / ca;
    } else {
      visH = project.designHeight;
      visW = project.designHeight * ca;
    }
    this.visW = visW;
    this.visH = visH;
    this.ndcScale = [2 / visW, -2 / visH];
    this.pxPerDesign = this.pixelHeight / visH;
  }

  private resetSmoothing() {
    this.smoothState.clear();
  }

  render(project: Project, frame: AudioFrameData, opts: RenderOptions = {}) {
    if (this.disposed) return;
    const gl = this.gl;
    this.ensureTargets();
    if (!this.sceneFbo) return;
    if (project.id !== this.lastProjectId) {
      this.lastProjectId = project.id;
      this.resetSmoothing();
    }
    if (frame.time < this.lastRenderTime - 0.05) this.resetSmoothing();
    const dt = clamp(frame.time - this.lastRenderTime, 0.001, 0.1) || 1 / 60;
    this.lastRenderTime = frame.time;
    this.updateProjection(project);
    this.updateCameraShake(project, frame, dt);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
    // The scene texture is often left bound to unit 0 after the previous pass.
    // Detach it before drawing into its own framebuffer to avoid a feedback loop.
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.viewport(0, 0, this.pixelWidth, this.pixelHeight);
    gl.clearColor(0.005, 0.005, 0.008, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.BLEND);

    this.drawBackground(project, frame);
    gl.enable(gl.BLEND);

    for (const layer of project.layers) {
      if (!layer.visible || layer.opacity <= 0.001) continue;
      this.drawLayer(project, layer, frame, dt);
    }

    // bloom
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA!);
    gl.viewport(0, 0, this.bloomW, this.bloomH);
    gl.useProgram(this.programs.bright.program);
    this.bindTexture(this.sceneTex!, 0);
    gl.uniform1i(this.programs.bright.u.u_tex, 0);
    gl.uniform1f(this.programs.bright.u.u_threshold, project.background.bloomThreshold);
    this.drawFullscreen();

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboB!);
    gl.viewport(0, 0, this.bloomW, this.bloomH);
    gl.useProgram(this.programs.blur.program);
    this.bindTexture(this.bloomA!, 0);
    gl.uniform1i(this.programs.blur.u.u_tex, 0);
    gl.uniform2f(this.programs.blur.u.u_texel, 1 / this.bloomW, 1 / this.bloomH);
    gl.uniform2f(this.programs.blur.u.u_dir, 1, 0);
    this.drawFullscreen();

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA!);
    gl.useProgram(this.programs.blur.program);
    this.bindTexture(this.bloomB!, 0);
    gl.uniform1i(this.programs.blur.u.u_tex, 0);
    gl.uniform2f(this.programs.blur.u.u_dir, 0, 1);
    this.drawFullscreen();

    // composite
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.pixelWidth, this.pixelHeight);
    gl.useProgram(this.programs.composite.program);
    this.bindTexture(this.sceneTex!, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomA!);
    gl.uniform1i(this.programs.composite.u.u_scene, 0);
    gl.uniform1i(this.programs.composite.u.u_bloom, 1);
    gl.uniform1f(this.programs.composite.u.u_strength, project.background.bloom);
    gl.uniform1f(this.programs.composite.u.u_grain, project.background.grain);
    gl.uniform1f(this.programs.composite.u.u_vignette, project.background.vignette);
    gl.uniform1f(this.programs.composite.u.u_time, frame.time);
    gl.uniform1f(this.programs.composite.u.u_aspect, this.pixelWidth / this.pixelHeight);
    gl.uniform1f(this.programs.composite.u.u_chroma, 0.0016);
    this.drawFullscreen();
    gl.activeTexture(gl.TEXTURE0);

    if (opts.watermark ?? project.watermark) this.drawWatermark(project);
    gl.flush();
  }

  private drawFullscreen() {
    const gl = this.gl;
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  private bindTexture(tex: WebGLTexture, unit: number) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }

  private drawBackground(project: Project, frame: AudioFrameData) {
    const gl = this.gl;
    const p = this.programs.background;
    gl.useProgram(p.program);
    const bg = project.background;
    const c1 = hexToRgb(bg.color1);
    const c2 = hexToRgb(bg.color2);
    const c3 = hexToRgb(bg.color3);
    gl.uniform3f(p.u.u_c1, c1[0], c1[1], c1[2]);
    gl.uniform3f(p.u.u_c2, c2[0], c2[1], c2[2]);
    gl.uniform3f(p.u.u_c3, c3[0], c3[1], c3[2]);
    gl.uniform1f(p.u.u_angle, bg.angle);
    gl.uniform1f(p.u.u_grain, bg.grain);
    gl.uniform1f(p.u.u_vignette, bg.vignette);
    gl.uniform1f(p.u.u_time, frame.time);
    gl.uniform1f(p.u.u_canvasAspect, this.pixelWidth / this.pixelHeight);
    gl.uniform2f(p.u.u_bgOffset, bg.offsetX, bg.offsetY);
    gl.uniform1f(p.u.u_bgZoom, bg.zoom);
    let useTex = 0;
    if (bg.imageSrc) {
      const img = this.getImage(bg.imageSrc);
      if (img?.ready && img.tex) {
        this.bindTexture(img.tex, 0);
        gl.uniform1i(p.u.u_tex, 0);
        gl.uniform1f(p.u.u_texAspect, img.width / img.height);
        useTex = 1;
      }
    }
    gl.uniform1f(p.u.u_useTex, useTex);
    gl.uniform1f(p.u.u_imageOpacity, bg.imageOpacity);
    this.drawFullscreen();
  }

  private computeMod(layer: Layer, frame: AudioFrameData, dt: number): Mod {
    const mod: Mod = {
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
      opacity: 1,
      glow: 1,
      intensity: 1,
      hue: 0,
    };
    for (const b of layer.behaviors) {
      const source = this.behaviorSource(b, frame);
      const key = `${layer.id}:${b.id}`;
      const prev = this.smoothState.get(key) ?? source;
      const tau = 0.012 + b.smoothing * 0.42;
      const s = prev + (source - prev) * (1 - Math.exp(-dt / tau));
      this.smoothState.set(key, s);
      const v = clamp(s, 0, 1.4);
      switch (b.target) {
        case 'scale':
          mod.scale += v * b.amount;
          break;
        case 'rotation':
          mod.rotation += v * b.amount;
          break;
        case 'x':
          mod.x += v * b.amount * 220;
          break;
        case 'y':
          mod.y += v * b.amount * 220;
          break;
        case 'opacity':
          mod.opacity *= 1 + b.amount * (v - 1);
          break;
        case 'glow':
          mod.glow *= 1 + v * b.amount;
          break;
        case 'intensity':
          mod.intensity *= 1 + v * b.amount;
          break;
        case 'hue':
          mod.hue += v * b.amount * Math.PI;
          break;
      }
    }
    mod.scale = clamp(mod.scale, 0.05, 4);
    mod.opacity = clamp(mod.opacity, 0, 2);
    mod.glow = clamp(mod.glow, 0, 4);
    mod.intensity = clamp(mod.intensity, 0, 2.5);
    return mod;
  }

  private behaviorSource(b: Behavior, frame: AudioFrameData): number {
    const src = b.source as string;
    switch (src) {
      case 'kick': return frame.kick;
      case 'bass': return frame.bass;
      case 'snare': return frame.snare;
      case 'low': return frame.low;
      case 'mid': return frame.mid;
      case 'high': case 'treble': return frame.high ?? frame.treble;
      case 'volume': return frame.volume;
      case 'beat': return frame.beat;
      case 'band': return frame.spectrum[clamp(b.band ?? 0, 0, 63)] ?? 0;
      default: return 0;
    }
  }

  private updateCameraShake(project: Project, frame: AudioFrameData, dt: number) {
    const shake = project.cameraShake;
    if (!shake?.enabled || shake.amount <= 0.0001) {
      this.shakeX += (0 - this.shakeX) * Math.min(1, dt * 8);
      this.shakeY += (0 - this.shakeY) * Math.min(1, dt * 8);
      return;
    }
    const source = this.behaviorSource({ id: 'cam', source: shake.source, target: 'x', amount: 1, smoothing: shake.smoothing } as Behavior, frame);
    const key = `cam:${shake.source}`;
    const prev = this.smoothState.get(key) ?? 0;
    const k = shake.smoothing <= 0 ? 1 : 1 - Math.exp(-dt / (0.016 + shake.smoothing * 0.25));
    const smoothed = prev + (source - prev) * k;
    this.smoothState.set(key, smoothed);
    const strength = smoothed * shake.amount;
    const t = frame.time * 28;
    this.shakeX = (Math.sin(t * 1.7) + Math.sin(t * 2.9) * 0.5) * strength * 18;
    this.shakeY = (Math.cos(t * 2.1) + Math.sin(t * 3.7) * 0.5) * strength * 18;
  }

  private drawLayer(project: Project, layer: Layer, frame: AudioFrameData, dt: number) {
    const mod = this.computeMod(layer, frame, dt);
    const opacity = clamp(layer.opacity * mod.opacity, 0, 1);
    if (opacity <= 0.001) return;
    const center: [number, number] = [layer.x + mod.x + this.shakeX, layer.y + mod.y + this.shakeY];
    switch (layer.type) {
      case 'particles':
        this.drawParticles(layer, mod, opacity, center, frame);
        break;
      case 'spectrumRing':
        this.drawRing(layer, mod, opacity, center, frame);
        break;
      case 'spectrumBars':
        this.drawBars(layer, mod, opacity, center, frame);
        break;
      case 'shape':
        this.drawShape(layer, mod, opacity, center);
        break;
      case 'image':
        this.drawImageLayer(layer, mod, opacity, center);
        break;
      case 'text':
        this.drawTextLayer(layer, mod, opacity, center);
        break;
    }
  }

  private drawParticles(
    layer: ParticlesLayer,
    mod: Mod,
    opacity: number,
    center: [number, number],
    frame: AudioFrameData,
  ) {
    const gl = this.gl;
    const p = this.programs.particles;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.particleVao);
    gl.blendFunc(gl.ONE, gl.ONE);
    const c1 = hexToRgb(layer.color1);
    const c2 = hexToRgb(layer.color2);
    gl.uniform2f(p.u.u_center, center[0], center[1]);
    gl.uniform2f(p.u.u_ndcScale, this.ndcScale[0], this.ndcScale[1]);
    gl.uniform1f(p.u.u_time, frame.time);
    gl.uniform1f(p.u.u_speed, layer.speed);
    gl.uniform1f(p.u.u_spread, layer.spread);
    gl.uniform1f(p.u.u_size, layer.size);
    gl.uniform1f(p.u.u_scalePx, this.pxPerDesign);
    gl.uniform1f(p.u.u_designH, this.visH);
    gl.uniform1f(p.u.u_twinkle, layer.twinkle);
    gl.uniform1f(p.u.u_intensity, mod.intensity + (frame.beat || 0) * (layer.beatReact ?? 0));
    gl.uniform1f(p.u.u_alpha, opacity * clamp(mod.glow, 0.2, 2));
    gl.uniform1i(p.u.u_mode, layer.mode === 'float' ? 1 : 0);
    gl.uniform3f(p.u.u_color1, c1[0], c1[1], c1[2]);
    gl.uniform3f(p.u.u_color2, c2[0], c2[1], c2[2]);
    gl.uniform1f(p.u.u_glow, layer.glow + (frame.beat || 0) * (layer.beatReact ?? 0) * 0.8);
    gl.uniform1f(p.u.u_hue, mod.hue + (frame.beat || 0) * (layer.beatHue ?? 0));
    const dirRad = ((layer.direction ?? 0) * Math.PI) / 180;
    gl.uniform1f(p.u.u_dir, dirRad);
    gl.uniform1f(p.u.u_dirRand, clamp(layer.directionRandom ?? 1, 0, 1));
    gl.uniform1f(p.u.u_tail, clamp(layer.tail ?? 0, 0, 1));
    gl.uniform1f(p.u.u_beat, frame.beat || 0);
    gl.uniform1f(p.u.u_beatReact, layer.beatReact ?? 0);
    gl.uniform1f(p.u.u_beatHue, layer.beatHue ?? 0);
    let useImg = 0;
    if (layer.imageSrc) {
      const img = this.getImage(layer.imageSrc);
      if (img?.ready && img.tex) {
        this.bindTexture(img.tex, 0);
        gl.uniform1i(p.u.u_image, 0);
        useImg = 1;
      }
    }
    gl.uniform1i(p.u.u_useImage, useImg);
    const count = clamp(Math.round(layer.count), 1, this.particleCount);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.bindVertexArray(null);
  }

  private drawRing(
    layer: SpectrumRingLayer,
    mod: Mod,
    opacity: number,
    center: [number, number],
    frame: AudioFrameData,
  ) {
    const gl = this.gl;
    const p = this.programs.ring;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.quadVao);
    gl.blendFunc(gl.ONE, gl.ONE);
    const size =
      (layer.radius + layer.baseLength + layer.maxLength * 2.1 + 70 + clamp(layer.glow, 0, 4) * 18) *
      mod.scale;
    const c1 = hexToRgb(layer.color1);
    const c2 = hexToRgb(layer.color2);
    const cg = hexToRgb(layer.glowColor);
    gl.uniform2f(p.u.u_center, center[0], center[1]);
    gl.uniform1f(p.u.u_size, size);
    gl.uniform1f(p.u.u_rot, (layer.rotation + mod.rotation) * DEG);
    gl.uniform2f(p.u.u_ndcScale, this.ndcScale[0], this.ndcScale[1]);
    gl.uniform1f(p.u.u_radius, layer.radius * mod.scale);
    gl.uniform1f(p.u.u_maxLength, layer.maxLength * mod.scale);
    gl.uniform1f(p.u.u_baseLength, layer.baseLength * mod.scale);
    gl.uniform1f(p.u.u_barFill, layer.barFill);
    gl.uniform1f(p.u.u_glow, clamp(layer.glow * mod.glow, 0, 5));
    gl.uniform1f(p.u.u_alpha, opacity);
    gl.uniform1f(p.u.u_hue, mod.hue);
    gl.uniform1f(p.u.u_intensity, mod.intensity);
    gl.uniform1f(p.u.u_ringRot, layer.angleOffset * DEG);
    gl.uniform1i(p.u.u_count, Math.max(4, Math.round(layer.barCount)));
    gl.uniform1i(p.u.u_mode, layer.mode === 'wave' ? 1 : layer.mode === 'dots' ? 2 : 0);
    gl.uniform1i(p.u.u_reverse, layer.reverse ? 1 : 0);
    gl.uniform1i(p.u.u_fill, layer.fill ? 1 : 0);
    gl.uniform3f(p.u.u_col1, c1[0], c1[1], c1[2]);
    gl.uniform3f(p.u.u_col2, c2[0], c2[1], c2[2]);
    gl.uniform3f(p.u.u_glowColor, cg[0], cg[1], cg[2]);
    gl.uniform1fv(p.u.u_spectrum, frame.spectrum);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private drawBars(
    layer: SpectrumBarsLayer,
    mod: Mod,
    opacity: number,
    center: [number, number],
    frame: AudioFrameData,
  ) {
    const gl = this.gl;
    const p = this.programs.bars;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.quadVao);
    gl.blendFunc(gl.ONE, gl.ONE);
    const hw = (layer.width * mod.scale) / 2;
    const hh = (layer.height * mod.scale) / 2;
    gl.uniform2f(p.u.u_center, center[0], center[1]);
    gl.uniform2f(p.u.u_size, hw + 20, hh + 40);
    gl.uniform1f(p.u.u_rot, (layer.rotation + mod.rotation) * DEG);
    gl.uniform2f(p.u.u_ndcScale, this.ndcScale[0], this.ndcScale[1]);
    gl.uniform2f(p.u.u_halfSize, hw, hh);
    gl.uniform1f(p.u.u_barGap, layer.gap);
    gl.uniform1i(
      p.u.u_anchor,
      layer.anchor === 'bottom' ? 0 : layer.anchor === 'top' ? 1 : 2,
    );
    gl.uniform1i(p.u.u_mirror, layer.mirror ? 1 : 0);
    gl.uniform1i(p.u.u_count, Math.max(8, Math.round(layer.barCount)));
    gl.uniform1f(p.u.u_glow, clamp(layer.glow * mod.glow, 0, 5));
    gl.uniform1f(p.u.u_alpha, opacity);
    gl.uniform1f(p.u.u_hue, mod.hue);
    gl.uniform1f(p.u.u_intensity, mod.intensity);
    const c1 = hexToRgb(layer.color1);
    const c2 = hexToRgb(layer.color2);
    const cg = hexToRgb(layer.glowColor);
    gl.uniform3f(p.u.u_col1, c1[0], c1[1], c1[2]);
    gl.uniform3f(p.u.u_col2, c2[0], c2[1], c2[2]);
    gl.uniform3f(p.u.u_glowColor, cg[0], cg[1], cg[2]);
    gl.uniform1fv(p.u.u_spectrum, frame.spectrum);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private drawShape(
    layer: ShapeLayer,
    mod: Mod,
    opacity: number,
    center: [number, number],
  ) {
    const gl = this.gl;
    const p = this.programs.quad;
    const isRing = layer.shape === 'ring' || (layer.shape === 'circle' && !layer.fill);
    const shapeId = isRing ? 2 : layer.shape === 'circle' ? 1 : 0;
    const hw = (Math.max(1, layer.width) / 2) * mod.scale;
    const hh = (Math.max(1, layer.height) / 2) * mod.scale;
    const c1 = hexToRgb(layer.color1);
    const c2 = hexToRgb(layer.color2);
    const cg = hexToRgb(layer.glowColor);
    const rot = (layer.rotation + mod.rotation) * DEG;
    const glow = clamp(layer.glow * mod.glow, 0, 5);
    const pad = Math.max(20, glow * 85);

    gl.useProgram(p.program);
    gl.bindVertexArray(this.quadVao);
    gl.uniform2f(p.u.u_center, center[0], center[1]);
    gl.uniform1f(p.u.u_rot, rot);
    gl.uniform2f(p.u.u_ndcScale, this.ndcScale[0], this.ndcScale[1]);
    gl.uniform2f(p.u.u_halfSize, hw, hh);
    gl.uniform1f(p.u.u_thickness, Math.max(0.5, layer.thickness) * mod.scale);
    gl.uniform1f(p.u.u_hue, mod.hue);
    gl.uniform3f(p.u.u_glowColor, cg[0], cg[1], cg[2]);
    gl.uniform1i(p.u.u_shape, shapeId);
    gl.uniform1f(p.u.u_useTex, 0);
    gl.uniform1f(p.u.u_maskCircle, 0);
    gl.uniform1i(p.u.u_maskShape, 0);
    gl.uniform1f(p.u.u_maskSoftness, 0.02);
    gl.uniform1f(p.u.u_maskRadius, 0.18);
    gl.uniform3f(p.u.u_tint, 1, 1, 1);
    gl.uniform1f(p.u.u_tintAmt, 0);
    gl.uniform3f(p.u.u_col1, c1[0], c1[1], c1[2]);
    gl.uniform3f(p.u.u_col2, c2[0], c2[1], c2[2]);

    if (glow > 0.01 && pad > 2) {
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform1f(p.u.u_glowOnly, 1);
      gl.uniform1f(p.u.u_glowRadius, Math.max(10, glow * 55));
      gl.uniform1f(p.u.u_glow, glow);
      gl.uniform1f(p.u.u_alpha, opacity);
      gl.uniform2f(p.u.u_size, hw + pad, hh + pad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(p.u.u_glowOnly, 0);
    gl.uniform1f(p.u.u_alpha, opacity);
    gl.uniform2f(p.u.u_size, hw + 1.5, hh + 1.5);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private resolveMaskShape(layer: ImageLayer): number {
    const shape = (layer as ImageLayer & { maskShape?: string }).maskShape;
    if (shape === 'circle' || (!shape && layer.maskCircle)) return 1;
    if (shape === 'rect') return 2;
    if (shape === 'rounded') return 3;
    if (shape === 'diamond') return 4;
    return 0;
  }

  private drawImageLayer(
    layer: ImageLayer,
    mod: Mod,
    opacity: number,
    center: [number, number],
  ) {
    const gl = this.gl;
    const img = this.getImage(layer.src);
    if (!img?.ready || !img.tex) return;
    const p = this.programs.quad;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.quadVao);
    const cg = hexToRgb(layer.glowColor);
    const tint = hexToRgb(layer.tint);
    const glow = clamp(layer.glow * mod.glow, 0, 5);
    const rot = (layer.rotation + mod.rotation) * DEG;
    const hw = (layer.width / 2) * mod.scale;
    const hh = (layer.height / 2) * mod.scale;
    const maskShape = this.resolveMaskShape(layer);
    const circleLike = maskShape === 1;
    const mhw = circleLike ? Math.min(hw, hh) : hw;
    const mhh = circleLike ? Math.min(hw, hh) : hh;
    const pad = Math.max(18, glow * 120);
    const softness = Math.max(0, layer.maskSoftness ?? 0.02);

    gl.uniform2f(p.u.u_center, center[0], center[1]);
    gl.uniform1f(p.u.u_rot, rot);
    gl.uniform2f(p.u.u_ndcScale, this.ndcScale[0], this.ndcScale[1]);
    gl.uniform1f(p.u.u_hue, mod.hue);
    gl.uniform3f(p.u.u_glowColor, cg[0], cg[1], cg[2]);
    gl.uniform3f(p.u.u_tint, tint[0], tint[1], tint[2]);
    gl.uniform1f(p.u.u_tintAmt, layer.tintAmount);
    gl.uniform1f(p.u.u_thickness, 1);
    gl.uniform1f(p.u.u_glow, glow);
    gl.uniform1f(p.u.u_alpha, opacity);
    gl.uniform1i(p.u.u_shape, circleLike ? 1 : 0);
    gl.uniform2f(p.u.u_halfSize, mhw, mhh);
    gl.uniform1i(p.u.u_maskShape, maskShape);
    gl.uniform1f(p.u.u_maskSoftness, softness);
    gl.uniform1f(p.u.u_maskRadius, clamp(layer.maskRadius ?? 0.18, 0, 1));
    gl.uniform1f(p.u.u_maskCircle, 0);

    if (glow > 0.01) {
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform1f(p.u.u_useTex, 1);
      gl.uniform1f(p.u.u_glowOnly, 1);
      this.bindTexture(img.tex, 0);
      gl.uniform1i(p.u.u_tex, 0);
      gl.uniform1f(p.u.u_glowRadius, Math.max(10, glow * 38));
      gl.uniform1f(p.u.u_alpha, opacity);
      gl.uniform2f(p.u.u_size, mhw + pad, mhh + pad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(p.u.u_glowOnly, 0);
    gl.uniform1f(p.u.u_useTex, 1);
    this.bindTexture(img.tex, 0);
    gl.uniform1i(p.u.u_tex, 0);
    gl.uniform1f(p.u.u_alpha, opacity);
    gl.uniform2f(p.u.u_size, mhw, mhh);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private drawTextLayer(
    layer: TextLayer,
    mod: Mod,
    opacity: number,
    center: [number, number],
  ) {
    const texture = this.getTextTexture(layer);
    if (!texture) return;
    const gl = this.gl;
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.drawTextTexture(texture, center[0], center[1], mod.scale, mod.rotation, opacity, mod.hue);
    if (mod.glow > 1.02) {
      gl.blendFunc(gl.ONE, gl.ONE);
      this.drawTextTexture(
        texture,
        center[0],
        center[1],
        mod.scale,
        mod.rotation,
        opacity * Math.min(1, (mod.glow - 1) * 0.55),
        mod.hue,
      );
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
  }

  private drawTextTexture(
    texture: TextTexture,
    x: number,
    y: number,
    scale: number,
    rotationDeg: number,
    alpha: number,
    hue: number,
  ) {
    const gl = this.gl;
    const p = this.programs.quad;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.quadVao);
    const hw = (texture.width / 2) * scale;
    const hh = (texture.height / 2) * scale;
    gl.uniform2f(p.u.u_center, x, y);
    gl.uniform2f(p.u.u_size, hw, hh);
    gl.uniform1f(p.u.u_rot, rotationDeg * DEG);
    gl.uniform2f(p.u.u_ndcScale, this.ndcScale[0], this.ndcScale[1]);
    gl.uniform2f(p.u.u_halfSize, hw, hh);
    gl.uniform1i(p.u.u_shape, 0);
    gl.uniform1f(p.u.u_thickness, 1);
    gl.uniform1f(p.u.u_useTex, 1);
    gl.uniform1f(p.u.u_maskCircle, 0);
    gl.uniform1i(p.u.u_maskShape, 0);
    gl.uniform1f(p.u.u_maskSoftness, 0.02);
    gl.uniform1f(p.u.u_maskRadius, 0.18);
    gl.uniform1f(p.u.u_glowOnly, 0);
    gl.uniform3f(p.u.u_col1, 1, 1, 1);
    gl.uniform3f(p.u.u_col2, 1, 1, 1);
    gl.uniform3f(p.u.u_glowColor, 1, 1, 1);
    gl.uniform3f(p.u.u_tint, 1, 1, 1);
    gl.uniform1f(p.u.u_tintAmt, 0);
    gl.uniform1f(p.u.u_glow, 0);
    gl.uniform1f(p.u.u_hue, hue);
    gl.uniform1f(p.u.u_alpha, alpha);
    this.bindTexture(texture.tex, 0);
    gl.uniform1i(p.u.u_tex, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private getTextTexture(layer: TextLayer): TextTexture | null {
    const key = JSON.stringify([
      layer.text,
      layer.fontSize,
      layer.fontWeight,
      layer.letterSpacing,
      layer.color,
      layer.glow.toFixed(2),
      layer.glowColor,
      layer.uppercase,
      layer.fontFamily,
    ]);
    return this.rasterizeText(key, {
      text: layer.uppercase ? layer.text.toUpperCase() : layer.text,
      fontSize: layer.fontSize,
      fontWeight: layer.fontWeight,
      letterSpacing: layer.letterSpacing,
      color: layer.color,
      glow: layer.glow,
      glowColor: layer.glowColor,
      fontFamily: layer.fontFamily,
    });
  }

  private rasterizeText(
    key: string,
    opts: {
      text: string;
      fontSize: number;
      fontWeight: number;
      letterSpacing: number;
      color: string;
      glow: number;
      glowColor: string;
      fontFamily: string;
    },
  ): TextTexture | null {
    const cached = this.textCache.get(key);
    if (cached) return cached;
    const scale = this.textScale;
    const lines = opts.text.split('\n');
    const fontPx = Math.max(6, opts.fontSize) * scale;
    const spacing = opts.letterSpacing * scale;
    const font = `${opts.fontWeight} ${fontPx}px "${opts.fontFamily}", "Archivo", Arial, sans-serif`;
    const measure = document.createElement('canvas').getContext('2d')!;
    measure.font = font;
    const widths = lines.map((line) => {
      const chars = Array.from(line);
      let w = 0;
      for (const ch of chars) {
        w += measure.measureText(ch).width;
        w += spacing;
      }
      return Math.max(0, w - (chars.length ? spacing : 0));
    });
    const maxW = Math.max(fontPx * 2, ...widths);
    const lineHeight = fontPx * 1.18;
    const glowPad = opts.glow > 0 ? fontPx * 0.7 : fontPx * 0.2;
    const canvasW = Math.ceil(maxW + glowPad * 2);
    const canvasH = Math.ceil(lines.length * lineHeight + glowPad * 2);
    if (canvasW > 8192 || canvasH > 4096) {
      return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d')!;
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    if (opts.glow > 0) {
      ctx.shadowColor = opts.glowColor;
      ctx.shadowBlur = Math.min(80, fontPx * 0.24 * opts.glow);
    }
    ctx.fillStyle = opts.color;
    lines.forEach((line, li) => {
      const y = glowPad + lineHeight * (li + 0.5);
      let x = glowPad + (maxW - widths[li]) / 2;
      const chars = Array.from(line);
      if (opts.glow > 0) {
        for (let pass = 0; pass < 2; pass++) {
          let cx = x;
          for (const ch of chars) {
            ctx.fillText(ch, cx, y);
            cx += ctx.measureText(ch).width + spacing;
          }
        }
      }
      for (const ch of chars) {
        ctx.fillText(ch, x, y);
        x += ctx.measureText(ch).width + spacing;
      }
    });

    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);
    const texture: TextTexture = {
      tex,
      width: canvasW / scale,
      height: canvasH / scale,
      canvasW,
      canvasH,
    };
    this.textCache.set(key, texture);
    return texture;
  }

  private getImage(src: string): ImageTexture | null {
    const cached = this.imageCache.get(src);
    if (cached) return cached;
    const entry: ImageTexture = { tex: null, width: 1, height: 1, ready: false };
    this.imageCache.set(src, entry);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (this.disposed) return;
      const gl = this.gl;
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
      entry.tex = tex;
      entry.width = img.naturalWidth || 1;
      entry.height = img.naturalHeight || 1;
      entry.ready = true;
    };
    img.onerror = () => {
      this.imageCache.delete(src);
    };
    img.src = src;
    return entry;
  }

  /** Render the project's brand watermark into the final frame. */
  drawWatermark(project: Project) {
    const gl = this.gl;
    const scaleFactor = Math.min(project.designWidth, project.designHeight) / 1080;
    const main = this.rasterizeText(`wm-main-${scaleFactor}`, {
      text: 'DD PROD VISUALS',
      fontSize: 17 * scaleFactor,
      fontWeight: 600,
      letterSpacing: 4.5 * scaleFactor,
      color: '#ffffff',
      glow: 0,
      glowColor: '#ffffff',
      fontFamily: 'Archivo',
    });
    const credit = this.rasterizeText('wm-credit-v2', {
      text: 'developed by DJ ROTBART',
      fontSize: 9.5 * scaleFactor,
      fontWeight: 500,
      letterSpacing: 2.4 * scaleFactor,
      color: '#ffffff',
      glow: 0,
      glowColor: '#ffffff',
      fontFamily: 'Archivo',
    });
    if (!main || !credit) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.pixelWidth, this.pixelHeight);
    gl.disable(gl.BLEND);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const marginX = 44 * scaleFactor;
    const marginY = 34 * scaleFactor;
    const mainX = project.designWidth / 2 - marginX - main.width / 2;
    const mainY = project.designHeight / 2 - marginY - main.height / 2 - credit.height * 0.55;
    const creditX = project.designWidth / 2 - marginX - credit.width / 2;
    const creditY = project.designHeight / 2 - marginY + credit.height * 0.55;
    this.drawTextTexture(main, mainX, mainY, 1, 0, 0.36, 0);
    this.drawTextTexture(credit, creditX, creditY, 1, 0, 0.26, 0);
  }

  dispose() {
    this.disposed = true;
    const gl = this.gl;
    this.destroyTargets();
    for (const img of this.imageCache.values()) if (img.tex) gl.deleteTexture(img.tex);
    for (const tex of this.textCache.values()) gl.deleteTexture(tex.tex);
    this.imageCache.clear();
    this.textCache.clear();
    gl.deleteBuffer(this.quadBuf);
    gl.deleteBuffer(this.particleBuf);
    gl.deleteVertexArray(this.quadVao);
    gl.deleteVertexArray(this.particleVao);
    for (const key of Object.keys(this.programs)) {
      gl.deleteProgram(this.programs[key].program);
    }
  }
}

export { hexToRgb };
