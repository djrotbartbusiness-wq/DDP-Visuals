export type BehaviorSource =
  | 'kick'
  | 'bass'
  | 'snare'
  | 'low'
  | 'mid'
  | 'high'
  | 'volume'
  | 'beat'
  | 'band';

export type BehaviorTarget =
  | 'scale'
  | 'rotation'
  | 'x'
  | 'y'
  | 'opacity'
  | 'glow'
  | 'intensity'
  | 'hue';

export interface Behavior {
  id: string;
  source: BehaviorSource;
  band?: number; // 0-63 when source === 'band'
  target: BehaviorTarget;
  amount: number; // -1 .. 1
  smoothing: number; // 0 .. 1
}

export interface LayerBase {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  behaviors: Behavior[];
}

export type ImageMaskShape = 'none' | 'circle' | 'rect' | 'rounded' | 'diamond';

export interface ImageLayer extends LayerBase {
  type: 'image';
  src: string;
  width: number;
  height: number;
  maskCircle: boolean; // legacy, migrated to maskShape
  maskShape: ImageMaskShape;
  maskSoftness: number; // 0..0.2
  maskRadius: number; // 0..1, for rounded rect
  glow: number;
  glowColor: string;
  role: 'logo' | 'image';
  tint: string;
  tintAmount: number;
}

export interface TextLayer extends LayerBase {
  type: 'text';
  text: string;
  fontSize: number;
  fontWeight: number;
  letterSpacing: number;
  color: string;
  glow: number;
  glowColor: string;
  uppercase: boolean;
  fontFamily: string;
}

export type ShapeKind = 'rect' | 'circle' | 'ring';

export interface ShapeLayer extends LayerBase {
  type: 'shape';
  shape: ShapeKind;
  width: number;
  height: number;
  thickness: number;
  color1: string;
  color2: string;
  glow: number;
  glowColor: string;
  fill: boolean;
}

export type RingMode = 'bars' | 'wave' | 'dots';

export interface SpectrumRingLayer extends LayerBase {
  type: 'spectrumRing';
  radius: number;
  barCount: number;
  baseLength: number;
  maxLength: number;
  barFill: number;
  mode: RingMode;
  fill: boolean;
  color1: string;
  color2: string;
  glow: number;
  glowColor: string;
  angleOffset: number;
  reverse: boolean;
}

export interface SpectrumBarsLayer extends LayerBase {
  type: 'spectrumBars';
  barCount: number;
  width: number;
  height: number;
  gap: number;
  anchor: 'bottom' | 'top' | 'center';
  mirror: boolean;
  color1: string;
  color2: string;
  glow: number;
  glowColor: string;
  angleOffset: number;
}

export interface ParticlesLayer extends LayerBase {
  type: 'particles';
  count: number;
  speed: number;
  spread: number;
  size: number;
  color1: string;
  color2: string;
  glow: number;
  mode: 'rush' | 'float';
  twinkle: number;
  direction: number; // degrees, 0=right, 90=down in screen space
  directionRandom: number; // 0..1
  imageSrc: string | null;
  tail: number; // 0..1 trail length
  beatReact: number; // 0..1 extra intensity/glow on beat
  beatHue: number; // 0..1 hue shift on beat
}

export type Layer =
  | ImageLayer
  | TextLayer
  | ShapeLayer
  | SpectrumRingLayer
  | SpectrumBarsLayer
  | ParticlesLayer;

export type LayerType = Layer['type'];

export interface ProjectBackground {
  color1: string;
  color2: string;
  color3: string;
  angle: number;
  imageSrc: string | null;
  imageOpacity: number;
  bloom: number;
  bloomThreshold: number;
  grain: number;
  vignette: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export interface CameraShake {
  enabled: boolean;
  source: BehaviorSource;
  amount: number; // 0..1
  smoothing: number; // 0..1
}

export interface DetectionChannelConfig {
  sensitivity: number; // 0..100
  threshold: number; // 0..1
  attack: number; // 0..1
  release: number; // 0..1
  smoothing: number; // 0..1
  noiseGate: number; // 0..1
  minTrigger: number; // 0..1
  cooldownMs: number;
}

export type DetectionPreset = 'very-low' | 'low' | 'normal' | 'high' | 'very-high' | 'ultra' | 'custom';

export interface DetectionSettings {
  preset: DetectionPreset;
  kick: DetectionChannelConfig;
  bass: DetectionChannelConfig;
  snare: DetectionChannelConfig;
  low: DetectionChannelConfig;
  mid: DetectionChannelConfig;
  high: DetectionChannelConfig;
}

export interface Project {
  id: string;
  name: string;
  templateId: string;
  designWidth: number;
  designHeight: number;
  background: ProjectBackground;
  layers: Layer[];
  watermark: boolean;
  cameraShake: CameraShake;
  detection?: DetectionSettings;
}

export interface Template {
  id: string;
  name: string;
  tagline: string;
  accent: string;
  category?: string;
  tags?: string[];
  project: Project;
}

export type QualityPriority = number; // 0 (small file) .. 100 (max quality)

export interface ExportSettings {
  format: 'auto' | 'mp4' | 'webm';
  width: number;
  height: number;
  fps: number;
  quality: QualityPriority;
  rangeStart: number;
  rangeEnd: number;
  turbo: boolean;
  watermark: boolean;
}

export interface AudioFrameData {
  time: number;
  spectrum: Float32Array;
  kick: number;
  bass: number;
  snare: number;
  low: number;
  mid: number;
  high: number;
  treble: number;
  volume: number;
  beat: number;
}

export interface AudioAnalysis {
  fps: number;
  frames: number;
  spectrum: Float32Array; // frames * 64
  kick: Float32Array;
  bass: Float32Array;
  snare: Float32Array;
  low: Float32Array;
  mid: Float32Array;
  high: Float32Array;
  treble: Float32Array;
  volume: Float32Array;
  beat: Float32Array;
}

export const BAND_COUNT = 64;

export const uid = (prefix = 'id') =>
  `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;

export const layerLabel: Record<LayerType, string> = {
  image: 'Image',
  text: 'Text',
  shape: 'Shape',
  spectrumRing: 'Spectrum Ring',
  spectrumBars: 'Spectrum Bars',
  particles: 'Particles',
};
