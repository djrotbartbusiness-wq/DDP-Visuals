import { useEffect, useRef } from 'react';
import { VisualRenderer } from '../engine/Renderer';
import { syntheticFrame } from '../audio/synth';
import type { Project } from '../types';

export function TemplatePreview({
  project,
  className = '',
  watermark = false,
  speed = 1,
  maxWidth = 900,
  autoplay = false,
  playOnHover = true,
}: {
  project: Project;
  className?: string;
  watermark?: boolean;
  speed?: number;
  maxWidth?: number;
  autoplay?: boolean;
  playOnHover?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    let renderer: VisualRenderer;
    try {
      renderer = new VisualRenderer(canvas, { preserveDrawingBuffer: true });
    } catch (err) {
      console.warn(err);
      return;
    }
    let raf = 0;
    let visible = true;
    let hovered = autoplay;
    let disposed = false;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const start = performance.now();
    let renderedOnce = false;

    const resize = () => {
      const w = Math.max(2, Math.min(maxWidth, host.clientWidth * dpr));
      const h = Math.max(2, host.clientHeight * dpr);
      renderer.setSize(w, h);
      if (!renderedOnce) {
        renderer.render(project, syntheticFrame(0.8), { watermark });
        renderedOnce = true;
      }
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
      },
      { rootMargin: '160px' },
    );
    io.observe(host);

    const onEnter = () => { if (playOnHover) hovered = true; };
    const onLeave = () => { if (playOnHover && !autoplay) hovered = false; };
    host.addEventListener('mouseenter', onEnter);
    host.addEventListener('mouseleave', onLeave);
    host.addEventListener('focusin', onEnter);
    host.addEventListener('focusout', onLeave);

    let lastDraw = 0;
    const frame = (stamp: number) => {
      if (disposed) return;
      const shouldPlay = visible && (autoplay || hovered);
      if (shouldPlay && stamp - lastDraw > 1000 / 30) {
        lastDraw = stamp;
        const time = ((performance.now() - start) / 1000) * speed;
        renderer.render(project, syntheticFrame(time), { watermark });
      } else if (!renderedOnce && visible) {
        renderer.render(project, syntheticFrame(0.8), { watermark });
        renderedOnce = true;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      host.removeEventListener('mouseenter', onEnter);
      host.removeEventListener('mouseleave', onLeave);
      host.removeEventListener('focusin', onEnter);
      host.removeEventListener('focusout', onLeave);
      renderer.dispose();
    };
  }, [project, watermark, speed, maxWidth, autoplay, playOnHover]);

  return (
    <div ref={hostRef} className={`preview-surface ${className}`}>
      <canvas ref={canvasRef} />
    </div>
  );
}
