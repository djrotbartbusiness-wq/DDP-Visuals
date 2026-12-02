import { VisualRenderer } from './engine/Renderer';
import { syntheticFrame } from './audio/synth';
import type { Project } from './types';

export async function generateThumbnail(project: Project, width = 640, height = 360): Promise<string> {
  const canvas = document.createElement('canvas');
  const renderer = new VisualRenderer(canvas, { preserveDrawingBuffer: true });
  try {
    renderer.setSize(width, height);
    // Render a few frames to let textures settle
    for (let i = 0; i < 6; i++) {
      renderer.render(project, syntheticFrame(0.9 + i * 0.05), { watermark: false });
      await new Promise((r) => setTimeout(r, 30));
    }
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    renderer.dispose();
  }
}
