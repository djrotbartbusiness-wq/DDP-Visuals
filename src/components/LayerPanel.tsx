import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LayoutTemplate,
  Layers,
  Music2,
  Plus,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useStudio } from '../store';
import { TEMPLATES } from '../engine/templates';
import { formatShortTime } from '../storage';
import { createImageLayer, layerTypeLabel } from '../layers';
import { fileToImage } from '../engine/media';
import type { LayerType } from '../types';
import { LayerIcon } from './layerIcons';
import { Divider } from './ui';

const ADD_TYPES: Array<{ type: LayerType; label: string }> = [
  { type: 'text', label: 'Text' },
  { type: 'spectrumRing', label: 'Ring' },
  { type: 'spectrumBars', label: 'Bars' },
  { type: 'particles', label: 'Particles' },
  { type: 'shape', label: 'Shape' },
  { type: 'image', label: 'Photo' },
];

export function LayerPanel({
  onUploadAudio,
  onDemoTrack,
  onLogoUpload,
  audioBusy,
  onClose,
}: {
  onUploadAudio: (file: File) => void;
  onDemoTrack: () => void;
  onLogoUpload: (file: File) => void;
  audioBusy: boolean;
  onClose?: () => void;
}) {
  const [tab, setTab] = useState<'templates' | 'layers'>('layers');
  const project = useStudio((s) => s.project);
  const selectedId = useStudio((s) => s.selectedId);
  const hasAudio = useStudio((s) => s.hasAudio);
  const audioName = useStudio((s) => s.audioName);
  const audioDuration = useStudio((s) => s.audioDuration);
  const selectLayer = useStudio((s) => s.selectLayer);
  const updateLayer = useStudio((s) => s.updateLayer);
  const removeLayer = useStudio((s) => s.removeLayer);
  const duplicateLayer = useStudio((s) => s.duplicateLayer);
  const moveLayer = useStudio((s) => s.moveLayer);
  const applyTemplate = useStudio((s) => s.applyTemplate);
  const newBlankProject = useStudio((s) => s.newBlankProject);
  const addLayer = useStudio((s) => s.addLayer);
  const addLayerOfType = useStudio((s) => s.addLayerOfType);
  const showToast = useStudio((s) => s.showToast);

  const logoInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const layerListRef = useRef<HTMLDivElement>(null);

  // Keep the active layer visible when it is picked from the canvas.
  useEffect(() => {
    if (!selectedId) return;
    const row = Array.from(
      layerListRef.current?.querySelectorAll<HTMLElement>('[data-layer-id]') ?? [],
    ).find((el) => el.dataset.layerId === selectedId);
    row?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);

  const addPhoto = async (file: File) => {
    try {
      const img = await fileToImage(file, 1600);
      const layer = createImageLayer({
        name: 'Photo',
        src: img.src,
        width: 620,
        height: Math.round((620 * img.height) / Math.max(1, img.width)),
        maskCircle: false,
        maskShape: 'none',
        maskSoftness: 0.02,
        maskRadius: 0.18,
        role: 'image',
        glow: 0.25,
        glowColor: '#ffffff',
      });
      addLayer(layer);
      showToast('Photo added');
      setTab('layers');
    } catch {
      showToast('Could not read that image');
    }
  };

  return (
    <aside className="sidebar">
      <div className="panel-tabs">
        <button
          className={`panel-tab ${tab === 'templates' ? 'is-active' : ''}`}
          onClick={() => setTab('templates')}
        >
          <LayoutTemplate size={14} /> Templates
        </button>
        <button
          className={`panel-tab ${tab === 'layers' ? 'is-active' : ''}`}
          onClick={() => setTab('layers')}
        >
          <Layers size={14} /> Layers
        </button>
        {onClose ? (
          <button className="icon-btn panel-close" onClick={onClose} aria-label="Close panel">
            <X size={15} />
          </button>
        ) : null}
      </div>

      <div className="sidebar__scroll">
        {tab === 'templates' ? (
          <div className="template-list">
            <p className="panel-note">
              Load a full scene, then swap the logo and track. You can undo a template change.
            </p>
            {TEMPLATES.map((template, i) => {
              const p = template.project;
              const active = project.templateId === template.id;
              return (
                <button
                  key={template.id}
                  className={`template-row ${active ? 'is-active' : ''}`}
                  onClick={() => {
                    applyTemplate(template);
                    setTab('layers');
                  }}
                >
                  <span
                    className="template-thumb"
                    style={{
                      background: `radial-gradient(circle at 50% 45%, ${p.background.color3} 0%, ${p.background.color2} 38%, ${p.background.color1} 100%)`,
                    }}
                  >
                    <i style={{ borderColor: template.accent }} />
                    <b style={{ color: template.accent }}>{String(i + 1).padStart(2, '0')}</b>
                  </span>
                  <span className="template-row__meta">
                    <strong>{template.name}</strong>
                    <small>
                      {p.designWidth}×{p.designHeight}
                    </small>
                  </span>
                  <span className="template-row__badge">{p.designWidth > p.designHeight ? '16:9' : p.designWidth === p.designHeight ? '1:1' : '9:16'}</span>
                </button>
              );
            })}
            <button
              className="btn btn--ghost btn--block"
              onClick={() => {
                newBlankProject();
                setTab('layers');
              }}
            >
              <Wand2 size={14} /> Blank canvas
            </button>
            <div className="tip-box">
              <strong>Tip</strong>
              <p>Double any layer to keep it. Every slider has its own undo step — use Ctrl+Z freely.</p>
            </div>
          </div>
        ) : (
          <div className="layers-view">
            <div className="layer-list" ref={layerListRef}>
              {[...project.layers].reverse().map((layer) => {
                const selected = layer.id === selectedId;
                return (
                  <div
                    key={layer.id}
                    data-layer-id={layer.id}
                    className={`layer-row ${selected ? 'is-active' : ''} ${!layer.visible ? 'is-hidden' : ''}`}
                    onClick={() => selectLayer(layer.id)}
                  >
                    <button
                      className="layer-row__eye icon-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateLayer(layer.id, { visible: !layer.visible });
                      }}
                      aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
                    >
                      {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                    </button>
                    <span className="layer-row__icon">
                      <LayerIcon type={layer.type} />
                    </span>
                    <span className="layer-row__name" title={layer.name}>
                      {layer.name}
                    </span>
                    <span className="layer-row__actions">
                      <button
                        className="icon-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateLayer(layer.id);
                        }}
                        aria-label="Duplicate layer"
                      >
                        <Copy size={12} />
                      </button>
                      <button
                        className="icon-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeLayer(layer.id);
                        }}
                        aria-label="Delete layer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </span>
                    {selected ? (
                      <span className="layer-row__order">
                        <button
                          className="icon-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveLayer(layer.id, 'up');
                          }}
                          aria-label="Move layer up"
                        >
                          <ChevronUp size={12} />
                        </button>
                        <button
                          className="icon-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveLayer(layer.id, 'down');
                          }}
                          aria-label="Move layer down"
                        >
                          <ChevronDown size={12} />
                        </button>
                      </span>
                    ) : null}
                  </div>
                );
              })}
              {!project.layers.length ? (
                <div className="empty-state small">
                  <p>No layers yet.</p>
                  <span>Add an object below or load a template.</span>
                </div>
              ) : null}
            </div>

            <Divider label="Add object" />
            <div className="add-grid">
              <button
                className="add-btn"
                onClick={() => addLayerOfType('text')}
                title={layerTypeLabel.text}
              >
                <Plus size={13} />
                <span>Text</span>
              </button>
              {ADD_TYPES.filter((t) => t.type !== 'text' && t.type !== 'image').map((t) => (
                <button
                  key={t.type}
                  className="add-btn"
                  onClick={() => addLayerOfType(t.type)}
                  title={layerTypeLabel[t.type]}
                >
                  <LayerIcon type={t.type} size={14} />
                  <span>{t.label}</span>
                </button>
              ))}
              <button className="add-btn" onClick={() => photoInput.current?.click()}>
                <ImageIcon size={14} />
                <span>Photo</span>
              </button>
              <button className="add-btn add-btn--wide" onClick={() => logoInput.current?.click()}>
                <Upload size={14} />
                <span>Logo</span>
              </button>
            </div>

            <Divider label="Assets" />
            <button className="asset-btn" onClick={() => logoInput.current?.click()}>
              <span className="asset-btn__icon">
                <ImageIcon size={16} />
              </span>
              <span className="asset-btn__text">
                <strong>Upload logo</strong>
                <small>PNG, JPG, WebP, SVG</small>
              </span>
              <Upload size={14} />
            </button>

            <button
              className={`asset-btn ${hasAudio ? 'is-loaded' : ''}`}
              onClick={() => audioInput.current?.click()}
              disabled={audioBusy}
            >
              <span className="asset-btn__icon">
                <Music2 size={16} />
              </span>
              <span className="asset-btn__text">
                <strong>{audioBusy ? 'Reading track…' : hasAudio ? audioName : 'Upload audio'}</strong>
                <small>
                  {hasAudio ? `${formatShortTime(audioDuration)} · click to replace` : 'MP3, WAV, OGG, M4A, FLAC'}
                </small>
              </span>
              <Upload size={14} />
            </button>

            <button className="asset-btn asset-btn--demo" onClick={onDemoTrack} disabled={audioBusy}>
              <span className="asset-btn__icon">
                <Wand2 size={16} />
              </span>
              <span className="asset-btn__text">
                <strong>Load demo beat</strong>
                <small>Original 140 BPM loop, generated in-browser</small>
              </span>
            </button>

            <div className="sidebar__foot">
              <span>{project.layers.length} layers</span>
              <span>·</span>
              <span>
                {project.designWidth}×{project.designHeight}
              </span>
            </div>
          </div>
        )}
      </div>

      <input
        ref={logoInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onLogoUpload(file);
          e.target.value = '';
        }}
      />
      <input
        ref={audioInput}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUploadAudio(file);
          e.target.value = '';
        }}
      />
      <input
        ref={photoInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void addPhoto(file);
          e.target.value = '';
        }}
      />
    </aside>
  );
}
