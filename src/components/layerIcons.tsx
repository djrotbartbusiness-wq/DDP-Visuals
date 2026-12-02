import {
  AudioLines,
  BarChart3,
  Circle,
  Image as ImageIcon,
  Sparkles,
  Type,
} from 'lucide-react';
import type { LayerType } from '../types';

export function LayerIcon({ type, size = 15 }: { type: LayerType; size?: number }) {
  switch (type) {
    case 'image':
      return <ImageIcon size={size} />;
    case 'text':
      return <Type size={size} />;
    case 'shape':
      return <Circle size={size} />;
    case 'spectrumRing':
      return <AudioLines size={size} />;
    case 'spectrumBars':
      return <BarChart3 size={size} />;
    case 'particles':
      return <Sparkles size={size} />;
    default:
      return <Circle size={size} />;
  }
}
