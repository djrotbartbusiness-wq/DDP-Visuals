import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Maximize2, Minimize2, MousePointer2, Scan, ZoomIn, ZoomOut, X } from 'lucide-react';
import { VisualRenderer } from '../engine/Renderer';
import { audioEngine } from '../engine/media';
import { syntheticFrame } from '../audio/synth';
import { useStudio } from '../store';
import type { AudioFrameData, Layer, Project } from '../types';
import { layerLabel } from '../types';

function bbox(layer: Layer) {
  if (layer.type === 'spectrumRing') {
    const size = (layer.radius + layer.baseLength + layer.maxLength + 40) * 2;
    return { w: size * layer.scale, h: size * layer.scale };
  }
  if (layer.type === 'spectrumBars') {
    return { w: layer.width * layer.scale, h: layer.height * layer.scale };
  }
  if (layer.type === 'text') {
    return {
      w: Math.max(80, layer.fontSize * Math.max(2, layer.text.length) * 0.62) * layer.scale,
      h: layer.fontSize * 1.5 * layer.scale,
    };
  }
  if (layer.type === 'particles') return { w: 0, h: 0 };
  return { w: layer.width * layer.scale, h: layer.height * layer.scale };
}

function hitTest(project: Project, x: number, y: number) {
  const reversed = [...project.layers].reverse();
  for (const layer of reversed) {
    if (!layer.visible || layer.type === 'particles') continue;
    const { w, h } = bbox(layer);
    if (Math.abs(x - layer.x) <= w / 2 && Math.abs(y - layer.y) <= h / 2) return layer;
  }
  return null;
}

export function PreviewCanvas({ onOpenExport }: { onOpenExport: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<VisualRenderer | null>(null);
  const projectRef = useRef(useStudio.getState().project);
  const qualityRef = useRef(useStudio.getState().quality);
  const playingRef = useRef(useStudio.getState().playing);
  const watermarkRef = useRef(true);
  const fitRef = useRef<'contain' | 'cover'>('contain');
  const dragRef = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const resizeRef = useRef<() => void>(() => {});
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [fps, setFps] = useState(60);
  const [fit, setFit] = useState<'contain' | 'cover'>('contain');
  const [showWatermark, setShowWatermark] = useState(true);
  const [frame, setFrame] = useState({ w: 640, h: 360 });
  const [isFullscreen, setIsFullscreen] = useState(false);

  const project = useStudio((s) => s.project);
  const selectedId = useStudio((s) => s.selectedId);
  const playing = useStudio((s) => s.playing);
  const quality = useStudio((s) => s.quality);
  const setQuality = useStudio((s) => s.setQuality);
  const hasAudio = useStudio((s) => s.hasAudio);

  useEffect(() => {
    projectRef.current = project;
  }, [project]);
  useEffect(() => {
    qualityRef.current = quality;
    resizeRef.current();
  }, [quality]);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsFullscreen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  useEffect(() => { resizeRef.current(); }, [isFullscreen]);
  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);
  useEffect(() => {
    watermarkRef.current = showWatermark;
  }, [showWatermark]);
  useEffect(() => {
    fitRef.current = fit;
  }, [fit]);

  // Size the stage surface to the project's aspect ratio so the preview never
  // crops the composition ("contain"), unless the user explicitly picks fill.
  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const layout = () => {
      const rect = workspace.getBoundingClientRect();
      const ar = useStudio.getState().project.designWidth / useStudio.getState().project.designHeight;
      const availW = Math.max(80, rect.width - 36);
      const availH = Math.max(80, rect.height - 36);
      let w: number;
      let h: number;
      if (fit === 'cover') {
        if (availW / availH > ar) {
          h = availH;
          w = h * ar;
        } else {
          w = availW;
          h = w / ar;
        }
      } else if (availW / availH > ar) {
        h = availH;
        w = h * ar;
      } else {
        w = availW;
        h = w / ar;
      }
      setFrame({ w: Math.round(w), h: Math.round(h) });
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(workspace);
    return () => ro.disconnect();
  }, [fit, project.designWidth, project.designHeight]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    let renderer: VisualRenderer;
    try {
      renderer = new VisualRenderer(canvas);
    } catch (err) {
      setError((err as Error).message);
      return;
    }
    rendererRef.current = renderer;

    let raf = 0;
    let visible = true;
    let frameCount = 0;
    let fpsWindow = performance.now();
    let currentScale = 1;
    const base = { w: 2, h: 2 };
    const autoRef = { down: 0, fpsHistory: [] as number[] };
    const dprBase = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = host.getBoundingClientRect();
      const q = qualityRef.current;
      const fixedH = { '360': 360, '480': 480, '720': 720, '1080': 1080, '2160': 2160 }[q as string];
      if (fixedH) {
        const aspect = (projectRef.current.designWidth || 16) / (projectRef.current.designHeight || 9);
        base.w = Math.max(2, Math.round(fixedH * aspect));
        base.h = fixedH;
        currentScale = 1;
        renderer.setSize(base.w, base.h);
        return;
      }
      const scale =
        q === 'low' ? 0.5 : q === 'medium' ? 0.72 : q === 'high' ? Math.min(1.5, dprBase * 1.25) : dprBase;
      base.w = Math.max(2, Math.round(rect.width * scale));
      base.h = Math.max(2, Math.round(rect.height * scale));
      currentScale = 1;
      renderer.setSize(base.w, base.h);
    };
    resizeRef.current = resize;
    resize();
    const ro = new ResizeObserver(() => resizeRef.current());
    ro.observe(host);
    const io = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
    });
    io.observe(host);

    const tick = () => {
      const p = projectRef.current;
      const now = performance.now();
      const time = hasAudio || playingRef.current ? audioEngine.getTime() : now / 1000;
      let data: AudioFrameData;
      if (hasAudio) {
        data = audioEngine.sample(time);
      } else if (playingRef.current) {
        data = audioEngine.sample(time);
      } else {
        data = syntheticFrame(time);
      }
      data.time = audioEngine.hasAudio ? audioEngine.getTime() : time;
      renderer.render(p, data, { watermark: watermarkRef.current && p.watermark });
      frameCount++;
      if (now - fpsWindow > 650) {
        const measured = Math.round((frameCount * 1000) / (now - fpsWindow));
        setFps(measured);
        frameCount = 0;
        fpsWindow = now;
        if (qualityRef.current === 'auto') {
          autoRef.fpsHistory.push(measured);
          if (autoRef.fpsHistory.length > 4) autoRef.fpsHistory.shift();
          const avg =
            autoRef.fpsHistory.reduce((a, b) => a + b, 0) / autoRef.fpsHistory.length;
          if (avg < 42 && currentScale > 0.55) {
            currentScale = Math.max(0.55, currentScale - 0.15);
            renderer.setSize(Math.round(base.w * currentScale), Math.round(base.h * currentScale));
          } else if (avg > 57 && currentScale < 1) {
            currentScale = Math.min(1, currentScale + 0.1);
            renderer.setSize(Math.round(base.w * currentScale), Math.round(base.h * currentScale));
          }
          autoRef.down = 0;
        }
      }
      if (visible) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      rendererRef.current = null;
      renderer.dispose();
    };
  }, [hasAudio]);

  const toDesign = (clientX: number, clientY: number) => {
    const host = hostRef.current!;
    const rect = host.getBoundingClientRect();
    const p = projectRef.current;
    const canvasAspect = rect.width / Math.max(1, rect.height);
    const designAspect = p.designWidth / p.designHeight;
    let visW: number;
    let visH: number;
    if (fitRef.current === 'cover') {
      if (canvasAspect > designAspect) {
        visH = p.designHeight;
        visW = visH * canvasAspect;
      } else {
        visW = p.designWidth;
        visH = visW / canvasAspect;
      }
    } else if (canvasAspect >= designAspect) {
      visW = p.designWidth;
      visH = p.designWidth / canvasAspect;
    } else {
      visH = p.designHeight;
      visW = p.designHeight * canvasAspect;
    }
    return {
      x: ((clientX - rect.left) / rect.width) * visW - visW / 2,
      y: ((clientY - rect.top) / rect.height) * visH - visH / 2,
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const pos = toDesign(e.clientX, e.clientY);
    const layer = hitTest(project, pos.x, pos.y);
    useStudio.getState().selectLayer(layer?.id ?? null);
    if (layer) {
      dragRef.current = { id: layer.id, dx: layer.x - pos.x, dy: layer.y - pos.y };
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // Capture isn't available for synthetic or already-released pointers.
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pos = toDesign(e.clientX, e.clientY);
    useStudio.getState().updateLayer(
      drag.id,
      { x: Math.round(pos.x + drag.dx), y: Math.round(pos.y + drag.dy) },
      'drag',
    );
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const selected = project.layers.find((l) => l.id === selectedId) ?? null;
  const selectedBox = selected ? bbox(selected) : null;
  const selectionStyle: CSSProperties | undefined =
    selected && selectedBox
      ? {
          left: `${50 + (selected.x / Math.max(1, project.designWidth)) * 100}%`,
          top: `${50 + (selected.y / Math.max(1, project.designHeight)) * 100}%`,
          width: `${Math.max(2.5, (Math.max(selectedBox.w, 48) / Math.max(1, project.designWidth)) * 100)}%`,
          height: `${Math.max(2.5, (Math.max(selectedBox.h, 48) / Math.max(1, project.designHeight)) * 100)}%`,
          transform: `translate(-50%, -50%) rotate(${selected.rotation}deg)`,
          opacity: selected.visible ? 1 : 0.4,
        }
      : undefined;

  if (error) {
    return (
      <div className="preview-error">
        <strong>WebGL2 unavailable</strong>
        <p>{error}</p>
        <span>Try Chrome or Edge with hardware acceleration enabled.</span>
      </div>
    );
  }

  return (
    <div className={`stage ${isFullscreen ? 'stage--fullscreen' : ''}`}>
      {isFullscreen && (
        <button className="stage__close-fullscreen" onClick={() => setIsFullscreen(false)} title="Exit fullscreen (Esc)">
          <X size={18} />
        </button>
      )}
      <div className="stage__toolbar">
        <span className="stage__badge">
          <i />
          {playing ? 'LIVE' : 'IDLE'} · {fps} FPS
        </span>
        <span className="stage__dimensions">
          {project.designWidth} × {project.designHeight}
        </span>
        <div className="stage__tools">
          <select
            className="stage__quality"
            value={quality}
            onChange={(e) => setQuality(e.target.value as any)}
            title="Preview quality / resolution"
          >
            <option value="auto">Auto</option>
            <option value="low">Low Graphics</option>
            <option value="medium">Medium Graphics</option>
            <option value="high">High Graphics</option>
            <option value="360">360p</option>
            <option value="480">480p</option>
            <option value="720">720p</option>
            <option value="1080">1080p</option>
            <option value="2160">4K</option>
          </select>
          <button
            className={`icon-btn ${fit === 'cover' ? 'is-on' : ''}`}
            onClick={() => setFit(fit === 'cover' ? 'contain' : 'cover')}
            title="Toggle fit / fill"
          >
            <Scan size={14} />
          </button>
          <button className="icon-btn" onClick={() => setZoom((z) => Math.max(0.5, z - 0.1))}>
            <ZoomOut size={14} />
          </button>
          <span className="stage__zoom">{Math.round(zoom * 100)}%</span>
          <button className="icon-btn" onClick={() => setZoom((z) => Math.min(2, z + 0.1))}>
            <ZoomIn size={14} />
          </button>
          <button
            className="icon-btn"
            onClick={() => {
              setZoom(1);
              setFit('contain');
            }}
            title="Reset view"
          >
            <Maximize2 size={14} />
          </button>
          <button
            className={`icon-btn ${isFullscreen ? 'is-on' : ''}`}
            onClick={() => setIsFullscreen(f => !f)}
            title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen preview'}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>
      <div className="stage__workspace" ref={workspaceRef}>
        <div className="stage__canvas-wrap">
          <div
            ref={hostRef}
            className={`stage__canvas is-selectable ${fit === 'cover' ? 'is-cover' : ''}`}
            style={{ width: frame.w, height: frame.h, transform: `scale(${zoom})` }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <canvas ref={canvasRef} />
            {selected && selectionStyle ? (
              <div
                className={`stage__selection ${selected.visible ? '' : 'is-hidden'}`}
                style={selectionStyle}
              >
                <span className="stage__selection-tag">
                  {selected.name}
                  <b>
                    X {Math.round(selected.x)} · Y {Math.round(selected.y)}
                  </b>
                </span>
              </div>
            ) : null}
          </div>
          <div className="stage__hint">
            <MousePointer2 size={12} /> click to select · drag to move
          </div>
        </div>
      </div>
      <div className="stage__status">
        <span>
          {selected ? (
            <>
              <MousePointer2 size={12} /> {layerLabel[selected.type]} · {selected.name}
            </>
          ) : (
            <>
              <MousePointer2 size={12} /> No layer selected
            </>
          )}
        </span>
        <div className="stage__status-right">
          <button
            className={`mini-toggle ${showWatermark ? 'is-on' : ''}`}
            onClick={() => setShowWatermark((v) => !v)}
          >
            watermark
          </button>
          <button className="btn btn--sm" onClick={onOpenExport}>
            Export video
          </button>
        </div>
      </div>
    </div>
  );
}
