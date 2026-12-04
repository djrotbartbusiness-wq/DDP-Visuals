import {
  type Behavior,
  type BehaviorSource,
  type BehaviorTarget,
  type DetectionChannelConfig,
  type DetectionPreset,
  type DetectionSettings,
  type ImageLayer,
  type Layer,
  type LayerType,
  type ParticlesLayer,
  type Project,
  type ShapeLayer,
  type SpectrumBarsLayer,
  type SpectrumRingLayer,
  type TextLayer,
  uid,
} from './types';
import { PLACEHOLDER_LOGO } from './engine/templates';

export const behaviorSourceLabel: Record<BehaviorSource, string> = {
  kick: 'Kick',
  bass: 'Bass',
  snare: 'Snare',
  low: 'Low',
  mid: 'Mids',
  high: 'Highs',
  volume: 'Volume',
  beat: 'Beat',
  band: 'Band',
};

export const behaviorTargetLabel: Record<BehaviorTarget, string> = {
  scale: 'Scale',
  rotation: 'Rotate',
  x: 'Move X',
  y: 'Move Y',
  opacity: 'Opacity',
  glow: 'Glow',
  intensity: 'Energy',
  hue: 'Hue',
};

export const layerTypeLabel: Record<LayerType, string> = {
  image: 'Image / logo',
  text: 'Text',
  shape: 'Shape',
  spectrumRing: 'Spectrum ring',
  spectrumBars: 'Spectrum bars',
  particles: 'Particles',
};

export const defaultBehavior = (partial: Partial<Behavior> = {}): Behavior => ({
  id: uid('bh'),
  source: 'bass',
  target: 'scale',
  amount: 0.12,
  smoothing: 0.5,
  ...partial,
});

const common = (name: string) => ({
  id: uid('ly'),
  name,
  visible: true,
  opacity: 1,
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  behaviors: [] as Behavior[],
});

export function createTextLayer(partial: Partial<TextLayer> = {}): TextLayer {
  return {
    ...common('Text'),
    type: 'text',
    text: 'Your Track Name',
    fontSize: 64,
    fontWeight: 600,
    letterSpacing: 6,
    color: '#ffffff',
    glow: 0,
    glowColor: '#ffffff',
    uppercase: true,
    fontFamily: 'Archivo',
    behaviors: [defaultBehavior({ source: 'beat', target: 'scale', amount: 0.04, smoothing: 0.35 })],
    ...partial,
  };
}

export function createImageLayer(partial: Partial<ImageLayer> = {}): ImageLayer {
  return {
    ...common('Image'),
    type: 'image',
    src: PLACEHOLDER_LOGO,
    width: 420,
    height: 420,
    maskCircle: false,
    maskShape: 'none',
    maskSoftness: 0.02,
    maskRadius: 0.18,
    glow: 0.6,
    glowColor: '#93c5fd',
    role: 'image',
    tint: '#ffffff',
    tintAmount: 0,
    behaviors: [],
    ...partial,
  };
}

export function createShapeLayer(partial: Partial<ShapeLayer> = {}): ShapeLayer {
  return {
    ...common('Shape'),
    type: 'shape',
    shape: 'circle',
    width: 320,
    height: 320,
    thickness: 8,
    color1: '#ffffff',
    color2: '#7dd3fc',
    glow: 0.8,
    glowColor: '#38bdf8',
    fill: true,
    behaviors: [defaultBehavior({ source: 'bass', target: 'scale', amount: 0.08 })],
    ...partial,
  };
}

export function createRingLayer(partial: Partial<SpectrumRingLayer> = {}): SpectrumRingLayer {
  return {
    ...common('Spectrum Ring'),
    type: 'spectrumRing',
    radius: 300,
    barCount: 80,
    baseLength: 12,
    maxLength: 120,
    barFill: 0.6,
    mode: 'bars',
    fill: false,
    color1: '#ffffff',
    color2: '#67e8f9',
    glow: 1,
    glowColor: '#22d3ee',
    angleOffset: -90,
    reverse: false,
    behaviors: [defaultBehavior({ source: 'bass', target: 'intensity', amount: 0.7 })],
    ...partial,
  };
}

export function createBarsLayer(partial: Partial<SpectrumBarsLayer> = {}): SpectrumBarsLayer {
  return {
    ...common('Spectrum Bars'),
    type: 'spectrumBars',
    barCount: 64,
    width: 900,
    height: 220,
    gap: 0.3,
    anchor: 'bottom',
    mirror: false,
    color1: '#ffffff',
    color2: '#a78bfa',
    glow: 0.8,
    glowColor: '#8b5cf6',
    angleOffset: 0,
    behaviors: [defaultBehavior({ source: 'volume', target: 'intensity', amount: 0.5 })],
    ...partial,
  };
}

export function createParticlesLayer(partial: Partial<ParticlesLayer> = {}): ParticlesLayer {
  return {
    ...common('Particles'),
    type: 'particles',
    count: 7000,
    speed: 0.9,
    spread: 2.2,
    size: 2.4,
    color1: '#ffffff',
    color2: '#7dd3fc',
    glow: 0.9,
    mode: 'rush',
    twinkle: 0.4,
    direction: 0,
    directionRandom: 1,
    imageSrc: null,
    tail: 0.2,
    beatReact: 0.35,
    beatHue: 0,
    behaviors: [defaultBehavior({ source: 'bass', target: 'intensity', amount: 0.4 })],
    ...partial,
  };
}

export function createLayer(type: LayerType): Layer {
  switch (type) {
    case 'text':
      return createTextLayer();
    case 'image':
      return createImageLayer();
    case 'shape':
      return createShapeLayer({ shape: 'ring', width: 300, height: 300, thickness: 2 });
    case 'spectrumRing':
      return createRingLayer();
    case 'spectrumBars':
      return createBarsLayer();
    case 'particles':
      return createParticlesLayer();
    default:
      return createTextLayer();
  }
}

const DEFAULT_CHANNEL: DetectionChannelConfig = {
  sensitivity: 60, threshold: 0.08, attack: 0.7, release: 0.25, smoothing: 0.2, noiseGate: 0.03, minTrigger: 0.05, cooldownMs: 90,
};

export const DETECTION_PRESETS: Record<Exclude<DetectionPreset, 'custom'>, Partial<DetectionChannelConfig>> = {
  'very-low': { sensitivity: 25, threshold: 0.18, noiseGate: 0.08, smoothing: 0.35 },
  low: { sensitivity: 40, threshold: 0.13, noiseGate: 0.05, smoothing: 0.28 },
  normal: { sensitivity: 60, threshold: 0.08, noiseGate: 0.03, smoothing: 0.2 },
  high: { sensitivity: 75, threshold: 0.05, noiseGate: 0.02, smoothing: 0.14 },
  'very-high': { sensitivity: 88, threshold: 0.03, noiseGate: 0.012, smoothing: 0.1 },
  ultra: { sensitivity: 96, threshold: 0.015, noiseGate: 0.006, smoothing: 0.07 },
};

export function defaultDetectionSettings(): DetectionSettings {
  return {
    preset: 'normal',
    kick: { ...DEFAULT_CHANNEL, sensitivity: 48, threshold: 0.15, minTrigger: 0.09, cooldownMs: 170, release: 0.22, smoothing: 0.18 },
    bass: { ...DEFAULT_CHANNEL, cooldownMs: 60, release: 0.18, smoothing: 0.28 },
    snare: { ...DEFAULT_CHANNEL, cooldownMs: 110, threshold: 0.1 },
    low: { ...DEFAULT_CHANNEL, smoothing: 0.25 },
    mid: { ...DEFAULT_CHANNEL },
    high: { ...DEFAULT_CHANNEL, sensitivity: 65, threshold: 0.06 },
  };
}

export function applyDetectionPreset(settings: DetectionSettings, preset: DetectionPreset): DetectionSettings {
  if (preset === 'custom') return { ...settings, preset };
  const p = DETECTION_PRESETS[preset];
  const apply = (c: DetectionChannelConfig) => ({ ...c, ...p });
  return { preset, kick: apply(settings.kick), bass: apply(settings.bass), snare: apply(settings.snare), low: apply(settings.low), mid: apply(settings.mid), high: apply(settings.high) };
}

export function cloneLayer(layer: Layer): Layer {
  const copy = JSON.parse(JSON.stringify(layer)) as Layer;
  copy.id = uid('ly');
  copy.name = `${layer.name} copy`;
  copy.behaviors = copy.behaviors.map((b) => ({ ...b, id: uid('bh') }));
  return copy;
}

export function imageFromFile(
  src: string,
  naturalWidth: number,
  naturalHeight: number,
  asLogo = false,
): ImageLayer {
  const maxW = asLogo ? 440 : 620;
  const ratio = naturalHeight / Math.max(1, naturalWidth);
  return createImageLayer({
    name: asLogo ? 'Logo' : 'Photo',
    src,
    width: maxW,
    height: Math.round(maxW * ratio),
    maskCircle: asLogo,
    maskShape: asLogo ? 'circle' : 'none',
    role: asLogo ? 'logo' : 'image',
    glow: asLogo ? 0.9 : 0.3,
    glowColor: asLogo ? '#60a5fa' : '#ffffff',
  });
}

export function projectAspect(project: Project) {
  return project.designWidth / project.designHeight;
}

export function findLogoLayer(project: Project): ImageLayer | null {
  const layer = project.layers.find((l) => l.type === 'image' && l.role === 'logo');
  return (layer as ImageLayer) ?? null;
}
