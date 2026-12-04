import {
  type Behavior,
  type ImageLayer,
  type Layer,
  type ParticlesLayer,
  type Project,
  type ShapeLayer,
  type SpectrumBarsLayer,
  type SpectrumRingLayer,
  type Template,
  type TextLayer,
  uid,
} from '../types';

const svg = (markup: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;

export const PLACEHOLDER_LOGO = svg(`
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#7dd3fc"/>
    </linearGradient>
    <radialGradient id="r" cx="50%" cy="40%" r="70%">
      <stop offset="0" stop-color="#1b2436"/>
      <stop offset="1" stop-color="#06080d"/>
    </radialGradient>
  </defs>
  <rect width="600" height="600" fill="url(#r)"/>
  <circle cx="300" cy="300" r="252" fill="none" stroke="url(#g)" stroke-width="2" opacity="0.35"/>
  <circle cx="300" cy="300" r="210" fill="none" stroke="url(#g)" stroke-width="1" opacity="0.2"/>
  <text x="300" y="338" font-family="Arial, Helvetica, sans-serif" font-size="196" font-weight="800" fill="url(#g)" text-anchor="middle" letter-spacing="-8">DD</text>
  <text x="300" y="425" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="600" fill="#ffffff" opacity="0.55" text-anchor="middle" letter-spacing="14">YOUR LOGO</text>
</svg>`);

const behavior = (
  source: Behavior['source'],
  target: Behavior['target'],
  amount: number,
  smoothing = 0.55,
  band?: number,
): Behavior => ({ id: uid('bh'), source, target, amount, smoothing, band });

const base = (name: string) => ({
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

const particles = (patch: Partial<ParticlesLayer> = {}): ParticlesLayer => ({
  ...base('Particles'),
  type: 'particles',
  count: 9000,
  speed: 1,
  spread: 2.4,
  size: 2.6,
  color1: '#ffffff',
  color2: '#8bd8ff',
  glow: 0.9,
  mode: 'rush',
  twinkle: 0.35,
  direction: 0,
  directionRandom: 1,
  imageSrc: null,
  tail: 0.2,
  beatReact: 0.35,
  beatHue: 0,
  ...patch,
});

const ring = (patch: Partial<SpectrumRingLayer> = {}): SpectrumRingLayer => ({
  ...base('Spectrum Ring'),
  type: 'spectrumRing',
  radius: 300,
  barCount: 80,
  baseLength: 14,
  maxLength: 120,
  barFill: 0.62,
  mode: 'bars',
  fill: false,
  color1: '#ffffff',
  color2: '#6ee7ff',
  glow: 1.1,
  glowColor: '#38bdf8',
  angleOffset: -90,
  reverse: false,
  ...patch,
});

const bars = (patch: Partial<SpectrumBarsLayer> = {}): SpectrumBarsLayer => ({
  ...base('Spectrum Bars'),
  type: 'spectrumBars',
  barCount: 64,
  width: 1280,
  height: 240,
  gap: 0.3,
  anchor: 'bottom',
  mirror: false,
  color1: '#ffffff',
  color2: '#a78bfa',
  glow: 0.9,
  glowColor: '#8b5cf6',
  angleOffset: 0,
  ...patch,
});

const text = (patch: Partial<TextLayer> = {}): TextLayer => ({
  ...base('Text'),
  type: 'text',
  text: 'Your Artist Name',
  fontSize: 52,
  fontWeight: 600,
  letterSpacing: 12,
  color: '#ffffff',
  glow: 0,
  glowColor: '#ffffff',
  uppercase: true,
  fontFamily: 'Archivo',
  ...patch,
});

const image = (patch: Partial<ImageLayer> = {}): ImageLayer => ({
  ...base('Logo'),
  type: 'image',
  src: PLACEHOLDER_LOGO,
  width: 340,
  height: 340,
  maskCircle: true,
  maskShape: 'circle',
  maskSoftness: 0.02,
  maskRadius: 0.18,
  glow: 0.8,
  glowColor: '#60a5fa',
  role: 'logo',
  tint: '#ffffff',
  tintAmount: 0,
  ...patch,
});

const shape = (patch: Partial<ShapeLayer> = {}): ShapeLayer => ({
  ...base('Shape'),
  type: 'shape',
  shape: 'ring',
  width: 360,
  height: 360,
  thickness: 2,
  color1: '#ffffff',
  color2: '#9ca3af',
  glow: 0.5,
  glowColor: '#ffffff',
  fill: true,
  ...patch,
});

const background = (patch: Partial<Project['background']> = {}) => ({
  color1: '#04050a',
  color2: '#0a1120',
  color3: '#20346b',
  angle: 90,
  imageSrc: null,
  imageOpacity: 1,
  bloom: 1,
  bloomThreshold: 0.62,
  grain: 0,
  vignette: 0.55,
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  ...patch,
});

const project = (patch: Partial<Project> & { layers: Layer[] }): Project => ({
  id: uid('prj'),
  name: 'Untitled visual',
  templateId: 'blank',
  designWidth: 1920,
  designHeight: 1080,
  background: background(),
  watermark: true,
  cameraShake: { enabled: false, source: 'kick', amount: 0.35, smoothing: 0.2 },
  ...patch,
});

const TRAP_NATION_LOGO = svg(`
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">
  <defs>
    <linearGradient id="rainbow" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#ff1d1d"/>
      <stop offset="16%" stop-color="#ff8a00"/>
      <stop offset="32%" stop-color="#ffe600"/>
      <stop offset="48%" stop-color="#35ff5d"/>
      <stop offset="64%" stop-color="#00d5ff"/>
      <stop offset="80%" stop-color="#4b7bff"/>
      <stop offset="100%" stop-color="#b14cff"/>
    </linearGradient>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="6" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <clipPath id="circleClip"><circle cx="600" cy="470" r="176"/></clipPath>
  </defs>

  <!-- wings -->
  <g filter="url(#glow)">
    <path d="M430 470 L170 365 L220 470 L170 575 Z" fill="#ffffff" opacity="0.96"/>
    <path d="M770 470 L1030 365 L980 470 L1030 575 Z" fill="#ffffff" opacity="0.96"/>
    <path d="M430 470 L170 365 L220 470 L170 575 Z" fill="none" stroke="url(#rainbow)" stroke-width="8"/>
    <path d="M770 470 L1030 365 L980 470 L1030 575 Z" fill="none" stroke="url(#rainbow)" stroke-width="8"/>
  </g>

  <!-- outer rainbow ring -->
  <circle cx="600" cy="470" r="214" fill="none" stroke="url(#rainbow)" stroke-width="10" filter="url(#glow)" opacity="0.95"/>

  <!-- emblem -->
  <circle cx="600" cy="470" r="188" fill="#f5f5f5"/>
  <circle cx="600" cy="470" r="188" fill="none" stroke="#ffffff" stroke-width="4"/>

  <g clip-path="url(#circleClip)">
    <rect x="400" y="280" width="400" height="380" fill="#ffffff"/>
    <!-- skyline -->
    <g fill="#0b0b0b">
      <rect x="412" y="520" width="34" height="130"/>
      <rect x="452" y="492" width="30" height="158"/>
      <rect x="488" y="540" width="24" height="110"/>
      <rect x="518" y="468" width="40" height="182"/>
      <rect x="564" y="505" width="28" height="145"/>
      <rect x="598" y="452" width="44" height="198"/>
      <rect x="648" y="496" width="30" height="154"/>
      <rect x="684" y="528" width="26" height="122"/>
      <rect x="716" y="484" width="38" height="166"/>
      <rect x="760" y="536" width="34" height="114"/>
      <rect x="400" y="610" width="400" height="60"/>
    </g>
    <!-- TRAP NATION -->
    <text x="600" y="430" text-anchor="middle" font-family="Impact, 'Arial Black', sans-serif" font-size="86" fill="#0a0a0a" letter-spacing="2">TRAP</text>
    <text x="600" y="505" text-anchor="middle" font-family="Impact, 'Arial Black', sans-serif" font-size="86" fill="#0a0a0a" letter-spacing="2">NATION</text>
  </g>

  <!-- Spectrum handwritten -->
  <g fill="none" stroke="#111111" stroke-linecap="round" stroke-linejoin="round">
    <path d="M470 250 C520 225, 560 225, 610 245 C640 255, 670 255, 700 235" stroke-width="8"/>
    <path d="M500 255 C455 250, 390 275, 330 330" stroke-width="6"/>
    <path d="M670 252 C715 250, 790 278, 855 330" stroke-width="6"/>
    <path d="M335 318 L330 330 L345 332" stroke-width="6"/>
    <path d="M850 318 L855 330 L840 332" stroke-width="6"/>
  </g>
  <text x="600" y="255" text-anchor="middle" font-family="'Segoe Script', 'Brush Script MT', cursive" font-size="72" fill="#111111">Spectrum</text>
</svg>`);

const trapCity = project({
  name: 'Trap Nation Spectrum',
  templateId: 'trap-city',
  cameraShake: { enabled: true, source: 'kick', amount: 0.22, smoothing: 0.18 },
  layers: [
    particles({
      name: 'Bokeh Drift',
      count: 4200,
      mode: 'float',
      spread: 1.35,
      speed: 0.18,
      size: 5.5,
      color1: '#ffb07a',
      color2: '#ffffff',
      glow: 0.7,
      twinkle: 0.85,
      opacity: 0.45,
      behaviors: [behavior('high', 'intensity', 0.45, 0.55), behavior('high', 'y', -0.03, 0.7)],
    }),
    shape({
      name: 'Fiery Horizon',
      shape: 'rect',
      x: 0,
      y: -40,
      width: 2200,
      height: 420,
      color1: '#ff6a1a',
      color2: '#7a0010',
      glow: 1.8,
      glowColor: '#ff3b1d',
      opacity: 0.55,
      behaviors: [behavior('bass', 'glow', 0.45, 0.35), behavior('mid', 'opacity', 0.12, 0.5)],
    }),
    ring({
      name: 'Rainbow Spectrum',
      radius: 350,
      barCount: 96,
      baseLength: 10,
      maxLength: 120,
      barFill: 0.56,
      color1: '#ff4d4d',
      color2: '#00d5ff',
      glow: 1.8,
      glowColor: '#ff9a3c',
      behaviors: [
        behavior('bass', 'intensity', 1.0, 0.3),
        behavior('bass', 'scale', 0.05, 0.25),
        behavior('beat', 'glow', 0.8, 0.2),
      ],
    }),
    ring({
      name: 'Rainbow Pulse',
      radius: 295,
      barCount: 72,
      baseLength: 6,
      maxLength: 52,
      barFill: 0.72,
      mode: 'wave',
      color1: '#ffe600',
      color2: '#b14cff',
      glow: 1.2,
      glowColor: '#8b5cf6',
      angleOffset: 90,
      reverse: true,
      opacity: 0.85,
      behaviors: [behavior('mid', 'intensity', 0.8, 0.35), behavior('kick', 'scale', 0.04, 0.15)],
    }),
    image({
      name: 'Trap Nation Emblem',
      src: TRAP_NATION_LOGO,
      width: 980,
      height: 735,
      maskCircle: false,
      maskShape: 'none',
      maskSoftness: 0.02,
      maskRadius: 0.18,
      glow: 0.55,
      glowColor: '#ffffff',
      role: 'logo',
      tint: '#ffffff',
      tintAmount: 0,
      behaviors: [behavior('kick', 'scale', 0.045, 0.12), behavior('bass', 'glow', 0.25, 0.35)],
    }),
    text({
      name: 'Artist Name',
      text: 'Your Artist Name',
      y: 392,
      fontSize: 44,
      letterSpacing: 14,
      opacity: 0.92,
      behaviors: [behavior('volume', 'opacity', 0.15, 0.6)],
    }),
  ],
  background: background({
    color1: '#050505',
    color2: '#150402',
    color3: '#441000',
    angle: 90,
    bloom: 1.35,
    bloomThreshold: 0.58,
    grain: 0.06,
    vignette: 0.6,
  }),
});

const neonHorizon = project({
  name: 'Neon Horizon',
  templateId: 'neon-horizon',
  layers: [
    particles({
      name: 'Dust',
      count: 3200,
      mode: 'float',
      spread: 1.12,
      speed: 0.22,
      size: 2.4,
      color1: '#ffe4f3',
      color2: '#8b5cf6',
      glow: 0.7,
      twinkle: 0.6,
      opacity: 0.7,
      behaviors: [behavior('high', 'intensity', 0.4, 0.6)],
    }),
    shape({
      name: 'Sun',
      shape: 'circle',
      x: 0,
      y: -110,
      width: 660,
      height: 660,
      color1: '#ffd9a0',
      color2: '#ff2d75',
      glow: 1.5,
      glowColor: '#ff4d94',
      opacity: 0.92,
      behaviors: [
        behavior('bass', 'scale', 0.13, 0.35),
        behavior('beat', 'glow', 0.5, 0.2),
      ],
    }),
    bars({
      name: 'Horizon Bars',
      y: 318,
      width: 1360,
      height: 280,
      anchor: 'bottom',
      barCount: 72,
      color1: '#ffffff',
      color2: '#ff4d94',
      glow: 1.2,
      glowColor: '#fb7185',
      behaviors: [
        behavior('volume', 'intensity', 0.65, 0.4),
        behavior('bass', 'scale', 0.02, 0.5),
      ],
    }),
    text({
      name: 'Title',
      text: 'NEON HORIZON',
      y: -408,
      fontSize: 88,
      fontWeight: 700,
      letterSpacing: 8,
      behaviors: [behavior('beat', 'opacity', 0.12, 0.35)],
    }),
    text({
      name: 'Subtitle',
      text: 'LIVE SET  —  2026',
      y: -326,
      fontSize: 18,
      letterSpacing: 14,
      opacity: 0.5,
    }),
    image({
      name: 'Logo',
      y: -110,
      width: 260,
      height: 260,
      opacity: 0.95,
      glow: 0.9,
      glowColor: '#fb7185',
      behaviors: [behavior('mid', 'scale', 0.045, 0.5)],
    }),
  ],
  background: background({
    color1: '#07030c',
    color2: '#170a2d',
    color3: '#7a1b55',
    bloom: 1.25,
    grain: 0.075,
    vignette: 0.62,
  }),
});

const monoWave = project({
  name: 'Mono Wave',
  templateId: 'mono-wave',
  layers: [
    particles({
      name: 'Paper Dust',
      count: 1400,
      mode: 'float',
      spread: 0.85,
      speed: 0.1,
      size: 1.8,
      color1: '#ffffff',
      color2: '#777777',
      glow: 0.3,
      twinkle: 0.5,
      opacity: 0.35,
    }),
    ring({
      name: 'Wave Ring',
      radius: 284,
      barCount: 144,
      mode: 'wave',
      baseLength: 0,
      maxLength: 96,
      barFill: 1,
      color1: '#ffffff',
      color2: '#8a8a8a',
      glow: 0.9,
      glowColor: '#ffffff',
      behaviors: [
        behavior('mid', 'intensity', 0.9, 0.4),
        behavior('bass', 'scale', 0.03, 0.5),
      ],
    }),
    bars({
      name: 'Base Bars',
      y: 430,
      width: 760,
      height: 70,
      barCount: 40,
      color1: '#ffffff',
      color2: '#6b7280',
      glow: 0.5,
      glowColor: '#ffffff',
      opacity: 0.7,
      behaviors: [behavior('volume', 'intensity', 0.5, 0.5)],
    }),
    image({
      name: 'Logo',
      width: 196,
      height: 196,
      glow: 0.4,
      glowColor: '#ffffff',
      behaviors: [behavior('beat', 'scale', 0.07, 0.2)],
    }),
    text({
      name: 'Title',
      text: 'MUSIC  /  VISUAL',
      y: 218,
      fontSize: 21,
      fontWeight: 500,
      letterSpacing: 14,
      opacity: 0.5,
    }),
    text({
      name: 'Footer',
      text: 'SIDE A  —  00:00',
      y: 248,
      fontSize: 12,
      fontWeight: 400,
      letterSpacing: 8,
      opacity: 0.28,
    }),
  ],
  background: background({
    color1: '#060606',
    color2: '#101010',
    color3: '#1c1c1c',
    bloom: 0.55,
    grain: 0.045,
    vignette: 0.45,
  }),
});

const chromeOrb = project({
  name: 'Chrome Bloom',
  templateId: 'chrome-bloom',
  layers: [
    particles({
      name: 'Sparks',
      count: 5200,
      spread: 2,
      speed: 0.6,
      size: 1.9,
      color1: '#ffffff',
      color2: '#93c5fd',
      glow: 1.4,
      twinkle: 0.7,
      opacity: 0.75,
      behaviors: [behavior('high', 'intensity', 0.6, 0.5)],
    }),
    shape({
      name: 'Orb Halo',
      shape: 'circle',
      width: 880,
      height: 880,
      color1: '#dbeafe',
      color2: '#1e3a8a',
      glow: 2,
      glowColor: '#60a5fa',
      opacity: 0.35,
      behaviors: [behavior('bass', 'scale', 0.1, 0.4)],
    }),
    shape({
      name: 'Orb',
      shape: 'circle',
      width: 560,
      height: 560,
      color1: '#f8fafc',
      color2: '#475569',
      glow: 1.8,
      glowColor: '#93c5fd',
      opacity: 0.9,
      behaviors: [
        behavior('bass', 'scale', 0.08, 0.35),
        behavior('beat', 'glow', 0.4, 0.2),
      ],
    }),
    ring({
      name: 'Chrome Ring',
      radius: 380,
      barCount: 160,
      baseLength: 6,
      maxLength: 96,
      barFill: 0.52,
      color1: '#ffffff',
      color2: '#60a5fa',
      glow: 1.3,
      glowColor: '#3b82f6',
      behaviors: [
        behavior('volume', 'intensity', 0.85, 0.4),
        behavior('bass', 'rotation', 9, 0.6),
      ],
    }),
    image({
      name: 'Logo',
      width: 250,
      height: 250,
      glow: 1,
      glowColor: '#ffffff',
      behaviors: [behavior('beat', 'scale', 0.05, 0.2)],
    }),
    text({
      name: 'Title',
      text: 'CHROME BLOOM',
      y: -404,
      fontSize: 58,
      fontWeight: 500,
      letterSpacing: 24,
      opacity: 0.85,
    }),
    text({
      name: 'Subtitle',
      text: 'UNRELEASED  —  2026',
      y: 344,
      fontSize: 14,
      letterSpacing: 12,
      opacity: 0.4,
    }),
  ],
  background: background({
    color1: '#02040a',
    color2: '#0a1324',
    color3: '#1e3a5f',
    bloom: 1.5,
    bloomThreshold: 0.55,
    grain: 0.06,
    vignette: 0.6,
  }),
});

const vertical = project({
  name: 'Reel Ready',
  templateId: 'vertical-reel',
  designWidth: 1080,
  designHeight: 1920,
  layers: [
    particles({
      name: 'Rush',
      count: 9000,
      spread: 2.5,
      speed: 1,
      size: 2.2,
      color1: '#ffffff',
      color2: '#a78bfa',
      glow: 1,
      behaviors: [behavior('bass', 'intensity', 0.5, 0.4)],
    }),
    ring({
      name: 'Outer Spectrum',
      radius: 252,
      barCount: 72,
      baseLength: 12,
      maxLength: 92,
      color1: '#ffffff',
      color2: '#c4b5fd',
      glow: 1.2,
      glowColor: '#8b5cf6',
      y: -190,
      behaviors: [
        behavior('bass', 'intensity', 0.9, 0.35),
        behavior('beat', 'scale', 0.05, 0.2),
      ],
    }),
    ring({
      name: 'Inner Spectrum',
      radius: 198,
      barCount: 84,
      baseLength: 6,
      maxLength: 48,
      color1: '#ffffff',
      color2: '#67e8f9',
      glow: 0.9,
      glowColor: '#22d3ee',
      y: -190,
      angleOffset: 90,
      reverse: true,
      behaviors: [behavior('high', 'intensity', 0.8, 0.4)],
    }),
    image({
      name: 'Logo',
      y: -190,
      width: 286,
      height: 286,
      glow: 0.9,
      glowColor: '#a78bfa',
      behaviors: [behavior('beat', 'scale', 0.06, 0.2)],
    }),
    text({
      name: 'Artist',
      text: 'Your Artist Name',
      y: 250,
      fontSize: 46,
      fontWeight: 700,
      letterSpacing: 10,
    }),
    text({
      name: 'Track',
      text: 'NEW TRACK  —  OUT NOW',
      y: 310,
      fontSize: 18,
      letterSpacing: 8,
      opacity: 0.5,
    }),
    bars({
      name: 'Bottom Bars',
      y: 800,
      width: 780,
      height: 150,
      barCount: 56,
      color1: '#ffffff',
      color2: '#a78bfa',
      glow: 0.8,
      glowColor: '#8b5cf6',
      behaviors: [behavior('volume', 'intensity', 0.6, 0.4)],
    }),
  ],
  background: background({
    color1: '#05030a',
    color2: '#0e0a20',
    color3: '#3b1d6e',
    bloom: 1.15,
    grain: 0.06,
    vignette: 0.55,
  }),
});

const trapNationClassic = project({
  name: 'Trap Nation Classic',
  templateId: 'trap-nation-classic',
  cameraShake: { enabled: true, source: 'kick', amount: 0.18, smoothing: 0.16 },
  layers: [
    particles({
      name: 'Star Dust',
      count: 2600,
      mode: 'float',
      spread: 1.4,
      speed: 0.12,
      size: 2.2,
      color1: '#ffffff',
      color2: '#7dd3fc',
      glow: 0.55,
      twinkle: 0.7,
      opacity: 0.35,
      behaviors: [behavior('high', 'intensity', 0.35, 0.6)],
    }),
    ring({
      name: 'Radial Spectrum',
      radius: 360,
      barCount: 128,
      baseLength: 8,
      maxLength: 170,
      barFill: 0.45,
      mode: 'bars',
      color1: '#ffffff',
      color2: '#ff3b3b',
      glow: 1.5,
      glowColor: '#ff4d4d',
      behaviors: [
        behavior('bass', 'intensity', 0.95, 0.28),
        behavior('beat', 'glow', 0.7, 0.18),
        behavior('kick', 'scale', 0.03, 0.14),
      ],
    }),
    ring({
      name: 'Inner Pulse',
      radius: 285,
      barCount: 96,
      baseLength: 2,
      maxLength: 45,
      barFill: 0.8,
      mode: 'wave',
      color1: '#ffffff',
      color2: '#9ca3af',
      glow: 0.7,
      glowColor: '#ffffff',
      opacity: 0.55,
      reverse: true,
      behaviors: [behavior('mid', 'intensity', 0.7, 0.35)],
    }),
    shape({
      name: 'Logo Ring',
      shape: 'ring',
      width: 500,
      height: 500,
      thickness: 3,
      color1: '#ffffff',
      color2: '#ff4d4d',
      glow: 0.8,
      glowColor: '#ff4d4d',
      opacity: 0.85,
      behaviors: [behavior('bass', 'scale', 0.025, 0.3)],
    }),
    image({
      name: 'Logo',
      src: PLACEHOLDER_LOGO,
      width: 430,
      height: 430,
      maskCircle: true,
      maskShape: 'circle',
      glow: 0.7,
      glowColor: '#ffffff',
      role: 'logo',
      behaviors: [behavior('kick', 'scale', 0.04, 0.12), behavior('beat', 'glow', 0.25, 0.2)],
    }),
    text({
      name: 'Artist',
      text: 'Your Artist Name',
      y: 430,
      fontSize: 40,
      fontWeight: 700,
      letterSpacing: 16,
      behaviors: [behavior('volume', 'opacity', 0.12, 0.6)],
    }),
    text({
      name: 'Title Overlay',
      text: 'TRACK TITLE',
      y: 470,
      fontSize: 18,
      fontWeight: 500,
      letterSpacing: 10,
      opacity: 0.55,
    }),
  ],
  background: background({
    color1: '#000000',
    color2: '#090909',
    color3: '#141414',
    bloom: 1.2,
    bloomThreshold: 0.58,
    grain: 0.05,
    vignette: 0.5,
  }),
});

const linePulse = project({
  name: 'Line Pulse',
  templateId: 'line-pulse',
  cameraShake: { enabled: true, source: 'bass', amount: 0.12, smoothing: 0.25 },
  layers: [
    particles({
      name: 'Ambient',
      count: 900,
      mode: 'float',
      spread: 1.1,
      speed: 0.08,
      size: 1.6,
      color1: '#ffffff',
      color2: '#6ee7ff',
      glow: 0.3,
      twinkle: 0.4,
      opacity: 0.25,
    }),
    bars({
      name: 'Center Line',
      y: 0,
      width: 1600,
      height: 360,
      barCount: 96,
      gap: 0.18,
      anchor: 'center',
      mirror: true,
      color1: '#ffffff',
      color2: '#22d3ee',
      glow: 1.4,
      glowColor: '#06b6d4',
      behaviors: [
        behavior('volume', 'intensity', 0.9, 0.35),
        behavior('bass', 'scale', 0.03, 0.4),
      ],
    }),
    bars({
      name: 'Bass Underline',
      y: 250,
      width: 1200,
      height: 80,
      barCount: 64,
      gap: 0.25,
      anchor: 'bottom',
      mirror: false,
      color1: '#67e8f9',
      color2: '#0ea5e9',
      glow: 0.9,
      glowColor: '#22d3ee',
      opacity: 0.65,
      behaviors: [behavior('bass', 'intensity', 0.8, 0.3)],
    }),
    text({
      name: 'Artist',
      text: 'YOUR ARTIST NAME',
      y: -320,
      fontSize: 28,
      fontWeight: 600,
      letterSpacing: 18,
      opacity: 0.7,
    }),
    text({
      name: 'Track',
      text: 'LINE PULSE',
      y: -270,
      fontSize: 72,
      fontWeight: 800,
      letterSpacing: 6,
      behaviors: [behavior('beat', 'glow', 0.25, 0.25)],
    }),
  ],
  background: background({
    color1: '#02040a',
    color2: '#030712',
    color3: '#06162a',
    bloom: 1.1,
    bloomThreshold: 0.6,
    grain: 0.04,
    vignette: 0.45,
  }),
});

const prismOrbit = project({
  name: 'Prism Orbit',
  templateId: 'prism-orbit',
  cameraShake: { enabled: true, source: 'mid', amount: 0.1, smoothing: 0.3 },
  layers: [
    particles({
      name: 'Prism Dust',
      count: 5000,
      spread: 1.9,
      speed: 0.45,
      size: 2.0,
      color1: '#f0abfc',
      color2: '#67e8f9',
      glow: 1.0,
      twinkle: 0.6,
      opacity: 0.55,
      behaviors: [behavior('high', 'intensity', 0.5, 0.5)],
    }),
    ring({
      name: 'Outer Orbit',
      radius: 390,
      barCount: 100,
      baseLength: 6,
      maxLength: 100,
      barFill: 0.35,
      mode: 'dots',
      color1: '#f472b6',
      color2: '#22d3ee',
      glow: 1.5,
      glowColor: '#c084fc',
      behaviors: [behavior('mid', 'intensity', 0.9, 0.35), behavior('bass', 'rotation', 6, 0.7)],
    }),
    ring({
      name: 'Inner Bars',
      radius: 250,
      barCount: 72,
      baseLength: 10,
      maxLength: 90,
      barFill: 0.55,
      mode: 'bars',
      color1: '#ffffff',
      color2: '#a78bfa',
      glow: 1.1,
      glowColor: '#8b5cf6',
      reverse: true,
      behaviors: [behavior('bass', 'intensity', 0.85, 0.3), behavior('beat', 'scale', 0.04, 0.2)],
    }),
    image({
      name: 'Logo',
      width: 280,
      height: 280,
      maskCircle: true,
      maskShape: 'circle',
      glow: 0.9,
      glowColor: '#c084fc',
      role: 'logo',
      behaviors: [behavior('kick', 'scale', 0.05, 0.15)],
    }),
    text({
      name: 'Title',
      text: 'PRISM ORBIT',
      y: 360,
      fontSize: 34,
      fontWeight: 700,
      letterSpacing: 20,
      opacity: 0.85,
    }),
  ],
  background: background({
    color1: '#06030f',
    color2: '#120826',
    color3: '#25124a',
    bloom: 1.3,
    bloomThreshold: 0.55,
    grain: 0.055,
    vignette: 0.58,
  }),
});

const velvetFrequency = project({
  name: 'Velvet Frequency',
  templateId: 'velvet-frequency',
  layers: [
    shape({
      name: 'Glow Plate',
      shape: 'rect',
      width: 1600,
      height: 500,
      y: 160,
      color1: '#4c0519',
      color2: '#000000',
      glow: 1.2,
      glowColor: '#be123c',
      opacity: 0.35,
      behaviors: [behavior('bass', 'glow', 0.3, 0.4)],
    }),
    bars({
      name: 'Velvet Bars',
      y: 260,
      width: 1500,
      height: 320,
      barCount: 80,
      gap: 0.22,
      anchor: 'bottom',
      mirror: false,
      color1: '#ffe4e6',
      color2: '#f43f5e',
      glow: 1.1,
      glowColor: '#fb7185',
      behaviors: [behavior('volume', 'intensity', 0.8, 0.35), behavior('beat', 'glow', 0.4, 0.2)],
    }),
    ring({
      name: 'Halo',
      radius: 220,
      barCount: 64,
      baseLength: 4,
      maxLength: 40,
      barFill: 0.9,
      mode: 'wave',
      color1: '#fecdd3',
      color2: '#e11d48',
      glow: 0.9,
      glowColor: '#fb7185',
      y: -120,
      opacity: 0.8,
      behaviors: [behavior('mid', 'intensity', 0.7, 0.4)],
    }),
    image({
      name: 'Logo',
      y: -120,
      width: 260,
      height: 260,
      maskCircle: true,
      maskShape: 'circle',
      glow: 0.7,
      glowColor: '#fb7185',
      role: 'logo',
      behaviors: [behavior('kick', 'scale', 0.045, 0.15)],
    }),
    text({
      name: 'Track',
      text: 'VELVET FREQUENCY',
      y: -380,
      fontSize: 64,
      fontWeight: 700,
      letterSpacing: 4,
    }),
    text({
      name: 'Artist',
      text: 'YOUR ARTIST NAME',
      y: -320,
      fontSize: 20,
      letterSpacing: 12,
      opacity: 0.55,
    }),
  ],
  background: background({
    color1: '#090205',
    color2: '#1a050d',
    color3: '#300814',
    bloom: 1.2,
    bloomThreshold: 0.6,
    grain: 0.07,
    vignette: 0.65,
  }),
});

const solarRing = project({
  name: 'Solar Ring',
  templateId: 'solar-ring',
  cameraShake: { enabled: true, source: 'kick', amount: 0.14, smoothing: 0.2 },
  layers: [
    particles({
      name: 'Solar Dust',
      count: 3500,
      mode: 'float',
      spread: 1.6,
      speed: 0.2,
      size: 2.4,
      color1: '#fde68a',
      color2: '#fb923c',
      glow: 0.8,
      twinkle: 0.5,
      opacity: 0.45,
    }),
    shape({
      name: 'Sun Core',
      shape: 'circle',
      width: 520,
      height: 520,
      color1: '#fff7ed',
      color2: '#f97316',
      glow: 1.8,
      glowColor: '#fb923c',
      opacity: 0.9,
      behaviors: [behavior('bass', 'scale', 0.08, 0.3), behavior('beat', 'glow', 0.4, 0.2)],
    }),
    ring({
      name: 'Solar Spectrum',
      radius: 360,
      barCount: 90,
      baseLength: 12,
      maxLength: 130,
      barFill: 0.5,
      color1: '#fef08a',
      color2: '#ef4444',
      glow: 1.4,
      glowColor: '#f97316',
      behaviors: [behavior('bass', 'intensity', 0.95, 0.3), behavior('high', 'hue', 0.08, 0.6)],
    }),
    image({
      name: 'Logo',
      width: 240,
      height: 240,
      maskCircle: true,
      maskShape: 'circle',
      glow: 0.5,
      glowColor: '#fde68a',
      role: 'logo',
      tint: '#111827',
      tintAmount: 0.15,
      behaviors: [behavior('kick', 'scale', 0.04, 0.15)],
    }),
    text({
      name: 'Artist',
      text: 'YOUR ARTIST NAME',
      y: 400,
      fontSize: 34,
      fontWeight: 700,
      letterSpacing: 14,
    }),
  ],
  background: background({
    color1: '#0b0400',
    color2: '#1c0a00',
    color3: '#431407',
    bloom: 1.35,
    bloomThreshold: 0.56,
    grain: 0.06,
    vignette: 0.62,
  }),
});

const pulseGrid = project({
  name: 'Pulse Grid',
  templateId: 'pulse-grid',
  cameraShake: { enabled: true, source: 'kick', amount: 0.12, smoothing: 0.2 },
  layers: [
    shape({ name: 'Grid Glow', shape: 'rect', width: 1920, height: 1080, color1: '#0f172a', color2: '#020617', glow: 0.4, glowColor: '#22d3ee', opacity: 0.25 }),
    bars({ name: 'Bottom Bars', y: 320, width: 1700, height: 320, barCount: 96, gap: 0.18, color1: '#22d3ee', color2: '#a78bfa', glow: 1.2, glowColor: '#22d3ee', behaviors: [behavior('kick', 'intensity', 0.9, 0.2), behavior('bass', 'scale', 0.03, 0.4)] }),
    bars({ name: 'Top Mirror', y: -320, width: 1700, height: 220, barCount: 96, gap: 0.18, anchor: 'top', color1: '#a78bfa', color2: '#22d3ee', glow: 0.8, glowColor: '#8b5cf6', opacity: 0.45, behaviors: [behavior('high', 'intensity', 0.7, 0.3)] }),
    text({ name: 'Title', text: 'PULSE GRID', y: -40, fontSize: 72, fontWeight: 800, letterSpacing: 8, behaviors: [behavior('kick', 'scale', 0.05, 0.15)] }),
    text({ name: 'Artist', text: 'YOUR ARTIST NAME', y: 40, fontSize: 20, letterSpacing: 12, opacity: 0.6 }),
  ],
  background: background({ color1: '#020617', color2: '#0b1020', color3: '#111827', bloom: 1.1, grain: 0.05, vignette: 0.55 }),
});

const auroraRing = project({
  name: 'Aurora Ring',
  templateId: 'aurora-ring',
  cameraShake: { enabled: true, source: 'bass', amount: 0.08, smoothing: 0.3 },
  layers: [
    particles({ name: 'Aurora Dust', count: 3500, mode: 'float', spread: 1.7, speed: 0.15, size: 2.2, color1: '#67e8f9', color2: '#a78bfa', glow: 0.8, twinkle: 0.7, opacity: 0.4, behaviors: [behavior('high', 'intensity', 0.4, 0.6)] }),
    ring({ name: 'Aurora Spectrum', radius: 340, barCount: 120, baseLength: 8, maxLength: 140, barFill: 0.45, color1: '#67e8f9', color2: '#c084fc', glow: 1.4, glowColor: '#22d3ee', behaviors: [behavior('bass', 'intensity', 0.9, 0.3), behavior('snare', 'glow', 0.4, 0.2)] }),
    ring({ name: 'Inner Wave', radius: 260, barCount: 96, mode: 'wave', baseLength: 0, maxLength: 50, color1: '#ffffff', color2: '#67e8f9', glow: 0.7, glowColor: '#67e8f9', opacity: 0.6, reverse: true, behaviors: [behavior('mid', 'intensity', 0.7, 0.35)] }),
    image({ name: 'Logo', width: 300, height: 300, maskCircle: true, maskShape: 'circle', glow: 0.8, glowColor: '#67e8f9', role: 'logo', behaviors: [behavior('kick', 'scale', 0.05, 0.12)] }),
    text({ name: 'Artist', text: 'YOUR ARTIST NAME', y: 360, fontSize: 34, letterSpacing: 14, opacity: 0.9 }),
  ],
  background: background({ color1: '#020617', color2: '#071226', color3: '#102a43', bloom: 1.2, grain: 0.05, vignette: 0.55 }),
});

const darkMatter = project({
  name: 'Dark Matter',
  templateId: 'dark-matter',
  layers: [
    ring({ name: 'Minimal Ring', radius: 320, barCount: 96, baseLength: 4, maxLength: 90, barFill: 0.35, color1: '#ffffff', color2: '#94a3b8', glow: 0.8, glowColor: '#ffffff', behaviors: [behavior('bass', 'intensity', 0.8, 0.35), behavior('kick', 'scale', 0.03, 0.2)] }),
    bars({ name: 'Sub Line', y: 380, width: 900, height: 60, barCount: 48, gap: 0.3, color1: '#e2e8f0', color2: '#64748b', glow: 0.4, glowColor: '#ffffff', opacity: 0.6, behaviors: [behavior('low', 'intensity', 0.6, 0.4)] }),
    text({ name: 'Title', text: 'DARK MATTER', y: -360, fontSize: 56, fontWeight: 700, letterSpacing: 10 }),
    text({ name: 'Artist', text: 'YOUR ARTIST NAME', y: 360, fontSize: 18, letterSpacing: 12, opacity: 0.5 }),
  ],
  background: background({ color1: '#030303', color2: '#0a0a0a', color3: '#141414', bloom: 0.7, grain: 0.04, vignette: 0.5 }),
});

const neonSurge = project({
  name: 'Neon Surge',
  templateId: 'neon-surge',
  cameraShake: { enabled: true, source: 'kick', amount: 0.16, smoothing: 0.18 },
  layers: [
    particles({ name: 'Neon Sparks', count: 6000, spread: 2.0, speed: 0.8, size: 2.0, color1: '#22d3ee', color2: '#f472b6', glow: 1.2, twinkle: 0.6, behaviors: [behavior('snare', 'intensity', 0.5, 0.3), behavior('high', 'intensity', 0.4, 0.4)] }),
    ring({ name: 'Surge Ring', radius: 330, barCount: 100, baseLength: 10, maxLength: 130, barFill: 0.5, color1: '#22d3ee', color2: '#f472b6', glow: 1.6, glowColor: '#22d3ee', behaviors: [behavior('kick', 'intensity', 1.0, 0.25), behavior('bass', 'scale', 0.04, 0.25)] }),
    shape({ name: 'Core', shape: 'circle', width: 420, height: 420, color1: '#0ea5e9', color2: '#ec4899', glow: 1.5, glowColor: '#22d3ee', opacity: 0.25, behaviors: [behavior('bass', 'scale', 0.08, 0.3)] }),
    image({ name: 'Logo', width: 260, height: 260, maskCircle: true, maskShape: 'circle', glow: 1.0, glowColor: '#f472b6', role: 'logo', behaviors: [behavior('kick', 'scale', 0.06, 0.12)] }),
    text({ name: 'Artist', text: 'YOUR ARTIST NAME', y: 360, fontSize: 38, fontWeight: 700, letterSpacing: 12 }),
  ],
  background: background({ color1: '#030712', color2: '#0f172a', color3: '#1e1b4b', bloom: 1.35, grain: 0.06, vignette: 0.58 }),
});

const blank = project({
  name: 'Untitled visual',
  templateId: 'blank',
  layers: [
    ring({ name: 'Spectrum Ring', radius: 300, behaviors: [behavior('bass', 'intensity', 0.8, 0.4)] }),
    image({ name: 'Logo', width: 320, height: 320, behaviors: [behavior('beat', 'scale', 0.06, 0.2)] }),
    text({ name: 'Artist Name', y: 300, fontSize: 46, letterSpacing: 14 }),
  ],
  background: background(),
});


export function cloneProject(project: Project, overrides?: Partial<Project>): Project {
  const p = JSON.parse(JSON.stringify(project)) as Project;
  p.id = uid('prj');
  p.layers = p.layers.map((l) => ({ ...l, id: uid('ly'), behaviors: (l.behaviors||[]).map((b:any)=>({ ...b, id: uid('bh') })) }));
  if (overrides) Object.assign(p, overrides);
  if (overrides?.layers) p.layers = overrides.layers as any;
  return p;
}

export function templateById(id: string): Template | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
export const TEMPLATES: Template[] = [
  { id: 'trap-nation-classic', name: 'Trap Nation Classic', tagline: 'Clean circle logo, radial spectrum, title overlay - the classic look.', accent: '#ff3b3b', category: 'Music Visualizers', tags: ['popular', 'circular'], project: trapNationClassic },
  { id: 'trap-city', name: 'Trap Nation Spectrum', tagline: 'Fiery horizon, rainbow spectrum wings, emblem thump, bokeh drift.', accent: '#ff5a1f', category: 'EDM Visualizers', tags: ['popular', 'edm'], project: trapCity },
  { id: 'line-pulse', name: 'Line Pulse', tagline: 'Pure line visualizer - sharp, minimal, bass-driven center wave.', accent: '#22d3ee', category: 'Waveform Visualizers', tags: ['minimal', 'waveform'], project: linePulse },
  { id: 'prism-orbit', name: 'Prism Orbit', tagline: 'Orbiting dots, inner bars, and prism glow for melodic drops.', accent: '#c084fc', category: 'Circular Visualizers', tags: ['circular', 'neon'], project: prismOrbit },
  { id: 'velvet-frequency', name: 'Velvet Frequency', tagline: 'Dark red velvet bars with a premium club-stage mood.', accent: '#fb7185', category: 'Audio Spectrum', tags: ['professional', 'bars'], project: velvetFrequency },
  { id: 'solar-ring', name: 'Solar Ring', tagline: 'A blazing sun core with a fiery spectrum halo.', accent: '#fb923c', category: 'Circular Visualizers', tags: ['edm', 'circular'], project: solarRing },
  { id: 'pulse-grid', name: 'Pulse Grid', tagline: 'High-energy mirrored bars with kick-driven punch.', accent: '#22d3ee', category: 'EDM Visualizers', tags: ['edm', 'popular'], project: pulseGrid },
  { id: 'aurora-ring', name: 'Aurora Ring', tagline: 'Aurora-toned circular spectrum with smooth atmospheric motion.', accent: '#67e8f9', category: 'Circular Visualizers', tags: ['cinematic', 'circular'], project: auroraRing },
  { id: 'dark-matter', name: 'Dark Matter', tagline: 'Minimal dark spectrum with precise low-end response.', accent: '#e2e8f0', category: 'Minimalist Visualizers', tags: ['minimal', 'professional'], project: darkMatter },
  { id: 'neon-surge', name: 'Neon Surge', tagline: 'Neon ring, sparks, and kick-reactive impact.', accent: '#f472b6', category: 'Neon Visualizers', tags: ['neon', 'edm'], project: neonSurge },
  { id: 'neon-horizon', name: 'Neon Horizon', tagline: 'Burning sun, mirrored bars, floating embers.', accent: '#ff4d94', category: 'Cinematic Visualizers', tags: ['cinematic', 'popular'], project: neonHorizon },
  { id: 'chrome-bloom', name: 'Chrome Bloom', tagline: 'Soft chrome orb with a dense spectral halo.', accent: '#93c5fd', category: 'Abstract Visualizers', tags: ['professional'], project: chromeOrb },
  { id: 'mono-wave', name: 'Mono Wave', tagline: 'Minimal monochrome waveform ring. Pure focus.', accent: '#e5e7eb', category: 'Minimalist Visualizers', tags: ['minimal'], project: monoWave },
  { id: 'vertical-reel', name: 'Reel Ready', tagline: '9:16 layout built for shorts, reels and TikTok.', accent: '#a78bfa', category: 'Music Visualizers', tags: ['popular'], project: vertical },
  { id: 'blank', name: 'Blank Canvas', tagline: 'Start from zero and build every layer yourself.', accent: '#9ca3af', category: 'Minimalist Visualizers', tags: ['minimal'], project: blank },
];
