import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStudio } from '../store';
import type {
  Behavior,
  BehaviorSource,
  BehaviorTarget,
  ImageLayer,
  Layer,
  ParticlesLayer,
  Project,
  ShapeLayer,
  SpectrumBarsLayer,
  SpectrumRingLayer,
  TextLayer,
} from '../types';
import { behaviorSourceLabel, behaviorTargetLabel, layerTypeLabel, applyDetectionPreset, defaultDetectionSettings } from '../layers';
import { audioEngine, fileToImage } from '../engine/media';
import {
  ColorField,
  Divider,
  NumberField,
  SelectField,
  SquareSlider,
  TextField,
  Toggle,
} from './ui';

const CONFIG_PRESETS = [
  { label: '16:9', w: 1920, h: 1080 },
  { label: '9:16', w: 1080, h: 1920 },
  { label: '1:1', w: 1080, h: 1080 },
] as const;

const sources: Array<{ value: BehaviorSource; label: string }> = (
  ['kick', 'bass', 'snare', 'low', 'mid', 'high', 'volume', 'beat', 'band'] as BehaviorSource[]
).map((v) => ({ value: v, label: behaviorSourceLabel[v] ?? v }));

const targets: Array<{ value: BehaviorTarget; label: string }> = (
  ['scale', 'rotation', 'x', 'y', 'opacity', 'glow', 'intensity', 'hue'] as BehaviorTarget[]
).map((v) => ({ value: v, label: behaviorTargetLabel[v] }));

function LiveDetectionMonitor() {
  const [levels, setLevels] = useState({ kick: 0, bass: 0, snare: 0, low: 0, mid: 0, high: 0, volume: 0 });
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const f = audioEngine.sample(performance.now() / 1000);
      setLevels({ kick: f.kick, bass: f.bass, snare: f.snare, low: f.low, mid: f.mid, high: f.high, volume: f.volume });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const rows: Array<[string, number, string]> = [
    ['Kick', levels.kick, '#ff6b6b'], ['Bass', levels.bass, '#ffa94d'], ['Snare', levels.snare, '#ffd43b'],
    ['Low', levels.low, '#69db7c'], ['Mid', levels.mid, '#4dabf7'], ['High', levels.high, '#da77f2'], ['Volume', levels.volume, '#e9ecef'],
  ];
  const status = (label:string,v:number)=>{ if(label==='Volume') return v>0.02?'Active':'Idle'; if(['Kick','Snare'].includes(label)) return v>0.18?'Detected':v>0.06?'Active':'Idle'; return v>0.12?'Active':'Idle'; };
  return (
    <div className="detection-monitor">
      {rows.map(([label, v, color]) => (
        <div key={label} className="detection-monitor__row">
          <span>{label}</span>
          <div className="detection-monitor__bar"><i style={{ width: `${Math.round(v * 100)}%`, background: color }} /></div>
          <em>{status(label,v)}</em>
        </div>
      ))}
    </div>
  );}

function DetectionSettingsPanel() {
  const project = useStudio((s) => s.project);
  const updateDetection = useStudio((s) => s.updateDetection);
  const det = project.detection ?? defaultDetectionSettings();
  const channels = ['kick','bass','snare','low','mid','high'] as const;
  const setPreset = (preset: any) => updateDetection(applyDetectionPreset(det, preset as any));
  const setCh = (ch: typeof channels[number], patch: any) => updateDetection({ [ch]: { ...(det as any)[ch], ...patch } } as any);
  return (
    <div className="detection-settings">
      <SelectField label="Sensitivity preset" value={det.preset} options={[
        {value:'very-low',label:'Very Low'},{value:'low',label:'Low'},{value:'normal',label:'Normal'},{value:'high',label:'High'},{value:'very-high',label:'Very High'},{value:'ultra',label:'Ultra Sensitive'},{value:'custom',label:'Custom'}
      ]} onChange={setPreset} />
      {channels.map((ch) => {
        const c = (det as any)[ch];
        return (
          <details key={ch} className="detection-channel">
            <summary>{ch.toUpperCase()} detection</summary>
            <SquareSlider label="Sensitivity" min={0} max={100} step={1} value={c.sensitivity} onChange={(v)=>setCh(ch,{sensitivity:v})} format={(v)=>Math.round(v)+'%'} />
            <SquareSlider label="Threshold" min={0} max={1} step={0.01} value={c.threshold} onChange={(v)=>setCh(ch,{threshold:v})} format={(v)=>v.toFixed(2)} />
            <SquareSlider label="Attack" min={0} max={1} step={0.01} value={c.attack} onChange={(v)=>setCh(ch,{attack:v})} format={(v)=>v.toFixed(2)} />
            <SquareSlider label="Release" min={0} max={1} step={0.01} value={c.release} onChange={(v)=>setCh(ch,{release:v})} format={(v)=>v.toFixed(2)} />
            <SquareSlider label="Smoothing" min={0} max={1} step={0.01} value={c.smoothing} onChange={(v)=>setCh(ch,{smoothing:v})} format={(v)=>v.toFixed(2)} />
            <SquareSlider label="Noise gate" min={0} max={0.2} step={0.005} value={c.noiseGate} onChange={(v)=>setCh(ch,{noiseGate:v})} format={(v)=>v.toFixed(3)} />
            <SquareSlider label="Cooldown (ms)" min={0} max={400} step={10} value={c.cooldownMs} onChange={(v)=>setCh(ch,{cooldownMs:v})} format={(v)=>Math.round(v)+'ms'} />
          </details>
        );
      })}
    </div>
  );
}

export function Inspector({ onClose }: { onClose?: () => void }) {
  const project = useStudio((s) => s.project);
  const selectedId = useStudio((s) => s.selectedId);
  const layer = project.layers.find((l) => l.id === selectedId) ?? null;
  const updateLayer = useStudio((s) => s.updateLayer);
  const removeLayer = useStudio((s) => s.removeLayer);
  const duplicateLayer = useStudio((s) => s.duplicateLayer);
  const selectLayer = useStudio((s) => s.selectLayer);
  const addBehavior = useStudio((s) => s.addBehavior);
  const updateBehavior = useStudio((s) => s.updateBehavior);
  const removeBehavior = useStudio((s) => s.removeBehavior);
  const updateBackground = useStudio((s) => s.updateBackground);
  const updateProjectMeta = useStudio((s) => s.updateProjectMeta);
  const updateCameraShake = useStudio((s) => s.updateCameraShake);
  const toggleWatermark = useStudio((s) => s.toggleWatermark);
  const showToast = useStudio((s) => s.showToast);
  const imageInput = useRef<HTMLInputElement>(null);
  const bgInput = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Start each newly selected layer at the top of its controls.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [selectedId]);

  return (
    <aside className="inspector">
      <div className="inspector__head">
        <span className="panel-label">{layer ? 'Layer' : 'Project'}</span>
        <div className="inspector__head-actions">
          {layer ? (
            <>
              <button
                className="icon-btn"
                onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                aria-label="Toggle visibility"
              >
                {layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
              <button
                className="icon-btn"
                onClick={() => duplicateLayer(layer.id)}
                aria-label="Duplicate"
              >
                <Copy size={14} />
              </button>
              <button
                className="icon-btn"
                onClick={() => {
                  removeLayer(layer.id);
                  onClose?.();
                }}
                aria-label="Delete"
              >
                <Trash2 size={14} />
              </button>
            </>
          ) : null}
          {onClose ? (
            <button className="icon-btn mobile-only" onClick={onClose} aria-label="Close inspector">
              <X size={15} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="inspector__scroll" ref={scrollRef}>
        {layer ? (
          <LayerInspector
            layer={layer}
            onImagePick={() => imageInput.current?.click()}
            onClose={onClose}
          />
        ) : (
          <>
            <div className="inspector-title">
              <span className="inspector-title__kicker">SCENE SETTINGS</span>
              <h2>{project.name}</h2>
              <p>
                Nothing selected. Pick a layer on the canvas or in the layer list. These are the
                project-wide settings.
              </p>
            </div>

            <Divider label="Live detection" />
            <LiveDetectionMonitor />
            <Divider label="Detection settings" />
            <DetectionSettingsPanel />

            <Divider label="Canvas format" />
            <div className="preset-grid">
              {CONFIG_PRESETS.map((p) => {
                const active = project.designWidth === p.w && project.designHeight === p.h;
                return (
                  <button
                    key={p.label}
                    className={`preset-btn ${active ? 'is-active' : ''}`}
                    onClick={() => {
                      updateProjectMeta({ designWidth: p.w, designHeight: p.h });
                      showToast(`Canvas set to ${p.label} — reposition layers if needed`);
                    }}
                  >
                    <span>{p.label}</span>
                    <small>
                      {p.w}×{p.h}
                    </small>
                  </button>
                );
              })}
            </div>
            <p className="hint-text">
              Export resolution can be anything — the canvas format only controls composition.
            </p>

            <Divider label="Background" />
            <ColorField
              label="Base color"
              value={project.background.color1}
              onChange={(color1) => updateBackground({ color1 })}
            />
            <ColorField
              label="Mid color"
              value={project.background.color2}
              onChange={(color2) => updateBackground({ color2 })}
            />
            <ColorField
              label="Glow color"
              value={project.background.color3}
              onChange={(color3) => updateBackground({ color3 })}
            />
            <SquareSlider
              label="Gradient angle"
              min={-180}
              max={180}
              value={project.background.angle}
              onChange={(angle) => updateBackground({ angle })}
              format={(v) => `${v}°`}
            />
            <div className="two-col">
              <button className="btn btn--ghost btn--sm" onClick={() => bgInput.current?.click()}>
                <Upload size={13} /> Background
              </button>
              {project.background.imageSrc ? (
                <button
                  className="btn btn--ghost btn--sm"
                  onClick={() => updateBackground({ imageSrc: null })}
                >
                  <X size={13} /> Remove image
                </button>
              ) : null}
            </div>
            {project.background.imageSrc ? (
              <>
                <SquareSlider
                  label="Image opacity"
                  min={0}
                  max={1}
                  step={0.01}
                  value={project.background.imageOpacity}
                  onChange={(imageOpacity) => updateBackground({ imageOpacity })}
                  format={(v) => `${Math.round(v * 100)}%`}
                />
                <SquareSlider
                  label="Image zoom"
                  min={0.4}
                  max={2.5}
                  step={0.01}
                  value={project.background.zoom}
                  onChange={(zoom) => updateBackground({ zoom })}
                  format={(v) => `${v.toFixed(2)}×`}
                />
              </>
            ) : null}

            <Divider label="Grade & glow" />
            <SquareSlider
              label="Bloom"
              min={0}
              max={2.5}
              step={0.01}
              value={project.background.bloom}
              onChange={(bloom) => updateBackground({ bloom })}
            />
            <SquareSlider
              label="Bloom threshold"
              min={0.2}
              max={0.95}
              step={0.01}
              value={project.background.bloomThreshold}
              onChange={(bloomThreshold) => updateBackground({ bloomThreshold })}
            />
            <SquareSlider
              label="Film grain"
              min={0}
              max={0.2}
              step={0.005}
              value={project.background.grain}
              onChange={(grain) => updateBackground({ grain })}
              format={(v) => v.toFixed(3)}
            />
            <SquareSlider
              label="Vignette"
              min={0}
              max={1}
              step={0.01}
              value={project.background.vignette}
              onChange={(vignette) => updateBackground({ vignette })}
            />

            <Divider label="Camera shake" />
            <Toggle
              label="Enable camera shake"
              hint="Global scene shake that reacts to audio"
              checked={project.cameraShake?.enabled ?? false}
              onChange={(enabled) => updateCameraShake({ enabled })}
            />
            {project.cameraShake?.enabled ? (
              <>
                <SelectField
                  label="React to"
                  value={project.cameraShake.source}
                  options={sources}
                  onChange={(source) => updateCameraShake({ source: source as Project['cameraShake']['source'] })}
                />
                <SquareSlider
                  label="Shake amount"
                  min={0}
                  max={1}
                  step={0.01}
                  value={project.cameraShake.amount}
                  onChange={(amount) => updateCameraShake({ amount })}
                  format={(v) => `${Math.round(v * 100)}%`}
                />
                <SquareSlider
                  label="Smoothing"
                  min={0}
                  max={1}
                  step={0.01}
                  value={project.cameraShake.smoothing}
                  onChange={(smoothing) => updateCameraShake({ smoothing })}
                  format={(v) => `${Math.round(v * 100)}%`}
                />
              </>
            ) : null}

            <Divider label="Brand" />
            <Toggle
              label="Show watermark"
              hint="DD PROD VISUALS · developed by DJ ROTBART"
              checked={project.watermark}
              onChange={toggleWatermark}
            />
            <p className="hint-text">
              The watermark is rendered into exports on request. Turn it off for a clean master.
            </p>
          </>
        )}
      </div>

      <input
        ref={bgInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            const img = await fileToImage(file, 1800);
            updateBackground({ imageSrc: img.src });
            showToast('Background updated');
          } catch {
            showToast('Could not read that image');
          }
        }}
      />
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file || !layer || layer.type !== 'image') return;
          try {
            const img = await fileToImage(file, 1600);
            if (layer.maskCircle) {
              updateLayer(
                layer.id,
                { src: img.src, width: layer.width, height: layer.width },
                'replace-image',
              );
            } else {
              const width = layer.width || 600;
              updateLayer(
                layer.id,
                { src: img.src, height: Math.round((width * img.height) / Math.max(1, img.width)) },
                'replace-image',
              );
            }
            showToast('Image replaced');
          } catch {
            showToast('Could not read that image');
          }
        }}
      />
    </aside>
  );
}

function LayerInspector({
  layer,
  onImagePick,
  onClose,
}: {
  layer: Layer;
  onImagePick: () => void;
  onClose?: () => void;
}) {
  const updateLayer = useStudio((s) => s.updateLayer);
  const addBehavior = useStudio((s) => s.addBehavior);
  const updateBehavior = useStudio((s) => s.updateBehavior);
  const removeBehavior = useStudio((s) => s.removeBehavior);
  const showToast = useStudio((s) => s.showToast);

  const set = (patch: Partial<Layer>, key?: string) => updateLayer(layer.id, patch, key);
  const number = (value: number, fallback = 0) => (Number.isFinite(value) ? value : fallback);

  return (
    <>
      <div className="inspector-title">
        <span className="inspector-title__kicker">{layerTypeLabel[layer.type]}</span>
        <h2>{layer.name}</h2>
        <p>{layerHelp(layer)}</p>
      </div>

      <TextField
        label="Layer name"
        value={layer.name}
        onChange={(name) => set({ name }, 'name')}
      />

      <Divider label="Transform" />
      <div className="two-col">
        <NumberField
          label="X"
          value={Math.round(layer.x)}
          onChange={(x) => set({ x }, 'x')}
          suffix="px"
          scrub
        />
        <NumberField
          label="Y"
          value={Math.round(layer.y)}
          onChange={(y) => set({ y }, 'y')}
          suffix="px"
          scrub
        />
      </div>
      <p className="hint-text">
        Drag the X / Y values sideways (hold Shift for fine control), or drag the layer on the
        canvas.
      </p>
      <SquareSlider
        label="Scale"
        min={0.1}
        max={3}
        step={0.01}
        value={layer.scale}
        onChange={(scale) => set({ scale }, 'scale')}
        format={(v) => `${v.toFixed(2)}×`}
      />
      <SquareSlider
        label="Rotation"
        min={-180}
        max={180}
        step={1}
        value={layer.rotation}
        onChange={(rotation) => set({ rotation }, 'rotation')}
        format={(v) => `${v}°`}
      />
      <SquareSlider
        label="Opacity"
        min={0}
        max={1}
        step={0.01}
        value={layer.opacity}
        onChange={(opacity) => set({ opacity }, 'opacity')}
        format={(v) => `${Math.round(v * 100)}%`}
      />

      <Divider label="Look" />
      {layer.type === 'image' ? (
        <ImageControls layer={layer} set={set} onImagePick={onImagePick} showToast={showToast} />
      ) : null}
      {layer.type === 'text' ? <TextControls layer={layer} set={set} /> : null}
      {layer.type === 'shape' ? <ShapeControls layer={layer} set={set} /> : null}
      {layer.type === 'spectrumRing' ? <RingControls layer={layer} set={set} /> : null}
      {layer.type === 'spectrumBars' ? <BarsControls layer={layer} set={set} /> : null}
      {layer.type === 'particles' ? <ParticleControls layer={layer} set={set} /> : null}

      <Divider label="Sound reactions" />
      <p className="hint-text">
        Chain any source to any property. Amount is how far the property moves; smoothing decides
        how quickly it follows.
      </p>
      <div className="behavior-list">
        {layer.behaviors.map((b, i) => (
          <BehaviorCard
            key={b.id}
            behavior={b}
            index={i}
            onChange={(patch) => updateBehavior(layer.id, b.id, patch)}
            onRemove={() => removeBehavior(layer.id, b.id)}
          />
        ))}
        {!layer.behaviors.length ? (
          <div className="empty-behavior">No reactions yet. Add one to make this layer move.</div>
        ) : null}
      </div>
      <button className="btn btn--ghost btn--block" onClick={() => addBehavior(layer.id)}>
        <Plus size={14} /> Add sound reaction
      </button>

      <div className="inspector__footer">
        <button className="btn btn--ghost btn--sm" onClick={onClose}>
          Done
        </button>
      </div>
    </>
  );
}

function layerHelp(layer: Layer) {
  switch (layer.type) {
    case 'image':
      return layer.role === 'logo'
        ? 'Your logo. Frame it with a shape mask, tune glow, and add sound reactions.'
        : 'A photo or logo layer. Drag it, mask it with shapes, and crop smoothly.';
    case 'text':
      return 'Single line or multi-line text, rasterized crisp at export size.';
    case 'shape':
      return 'Procedural shapes — perfect for rims, halos and solid geometry.';
    case 'spectrumRing':
      return 'A radial spectrum. Bars, a continuous wave or dots.';
    case 'spectrumBars':
      return 'Classic spectrum bars anchored to an edge or the center.';
    case 'particles':
      return 'GPU particles. Rush mode throws them from behind the logo into the camera.';
    default:
      return '';
  }
}

type SetLayer = (patch: Partial<Layer>, key?: string) => void;

function ImageControls({
  layer,
  set,
  onImagePick,
  showToast,
}: {
  layer: ImageLayer;
  set: SetLayer;
  onImagePick: () => void;
  showToast: (msg: string) => void;
}) {
  return (
    <>
      <button className="btn btn--ghost btn--block" onClick={onImagePick}>
        <ImageIcon size={14} /> Replace image
      </button>
      <SelectField
        label="Mask / frame"
        value={layer.maskShape ?? (layer.maskCircle ? 'circle' : 'none')}
        options={[
          { value: 'none', label: 'None' },
          { value: 'circle', label: 'Circle' },
          { value: 'rect', label: 'Rectangle' },
          { value: 'rounded', label: 'Rounded rect' },
          { value: 'diamond', label: 'Diamond' },
        ]}
        onChange={(maskShape) => {
          const next = maskShape as ImageLayer['maskShape'];
          set(
            {
              maskShape: next,
              maskCircle: next === 'circle',
              height: next === 'circle' ? layer.width : layer.height,
            },
            'mask',
          );
        }}
      />
      {(layer.maskShape ?? (layer.maskCircle ? 'circle' : 'none')) !== 'none' ? (
        <SquareSlider
          label="Mask softness"
          min={0}
          max={0.12}
          step={0.001}
          value={layer.maskSoftness ?? 0.02}
          onChange={(maskSoftness) => set({ maskSoftness }, 'maskSoftness')}
          format={(v) => `${Math.round(v * 1000) / 10}%`}
        />
      ) : null}
      {(layer.maskShape ?? 'none') === 'rounded' ? (
        <SquareSlider
          label="Corner radius"
          min={0}
          max={1}
          step={0.01}
          value={layer.maskRadius ?? 0.18}
          onChange={(maskRadius) => set({ maskRadius }, 'maskRadius')}
          format={(v) => `${Math.round(v * 100)}%`}
        />
      ) : null}
      {(layer.maskShape ?? (layer.maskCircle ? 'circle' : 'none')) === 'circle' ? (
        <SquareSlider
          label="Logo size"
          min={60}
          max={900}
          value={layer.width}
          onChange={(v) => set({ width: v, height: v }, 'size')}
          format={(v) => `${v}px`}
        />
      ) : (
        <div className="two-col">
          <NumberField
            label="Width"
            value={Math.round(layer.width)}
            min={20}
            max={4000}
            onChange={(width) => set({ width }, 'width')}
            suffix="px"
          />
          <NumberField
            label="Height"
            value={Math.round(layer.height)}
            min={20}
            max={4000}
            onChange={(height) => set({ height }, 'height')}
            suffix="px"
          />
        </div>
      )}
      <ColorField
        label="Glow color"
        value={layer.glowColor}
        onChange={(glowColor) => set({ glowColor }, 'glowColor')}
      />
      <SquareSlider
        label="Glow"
        min={0}
        max={3}
        step={0.01}
        value={layer.glow}
        onChange={(glow) => set({ glow }, 'glow')}
      />
      <Toggle
        label="Logo layer"
        hint="Logo uploads replace this layer"
        checked={layer.role === 'logo'}
        onChange={(isLogo) => {
          set({ role: isLogo ? 'logo' : 'image' }, 'role');
          showToast(isLogo ? 'This layer receives logo uploads' : 'Layer set as a normal image');
        }}
      />
    </>
  );
}

function TextControls({ layer, set }: { layer: TextLayer; set: SetLayer }) {
  return (
    <>
      <TextField label="Text" value={layer.text} onChange={(text) => set({ text }, 'text')} multiline />
      <div className="two-col">
        <NumberField
          label="Size"
          value={Math.round(layer.fontSize)}
          min={6}
          max={300}
          onChange={(fontSize) => set({ fontSize }, 'fontSize')}
          suffix="px"
        />
        <NumberField
          label="Tracking"
          value={Math.round(layer.letterSpacing)}
          min={-20}
          max={80}
          onChange={(letterSpacing) => set({ letterSpacing }, 'ls')}
          suffix="px"
        />
      </div>
      <div className="two-col">
        <SelectField
          label="Weight"
          value={String(layer.fontWeight)}
          options={[
            { value: '300', label: 'Light' },
            { value: '400', label: 'Regular' },
            { value: '500', label: 'Medium' },
            { value: '600', label: 'Semi' },
            { value: '700', label: 'Bold' },
            { value: '800', label: 'Heavy' },
          ]}
          onChange={(v) => set({ fontWeight: Number(v) }, 'weight')}
        />
        <SelectField
          label="Font"
          value={layer.fontFamily}
          options={[
            { value: 'Archivo', label: 'Archivo' },
            { value: 'JetBrains Mono', label: 'JetBrains' },
            { value: 'Arial', label: 'Arial' },
          ]}
          onChange={(fontFamily) => set({ fontFamily }, 'font')}
        />
      </div>
      <ColorField label="Text color" value={layer.color} onChange={(color) => set({ color }, 'color')} />
      <ColorField
        label="Glow color"
        value={layer.glowColor}
        onChange={(glowColor) => set({ glowColor }, 'glow')}
      />
      <SquareSlider
        label="Glow"
        min={0}
        max={2}
        step={0.01}
        value={layer.glow}
        onChange={(glow) => set({ glow }, 'glow')}
      />
      <Toggle
        label="Uppercase"
        checked={layer.uppercase}
        onChange={(uppercase) => set({ uppercase }, 'case')}
      />
    </>
  );
}

function ShapeControls({ layer, set }: { layer: ShapeLayer; set: SetLayer }) {
  return (
    <>
      <SelectField
        label="Shape"
        value={layer.shape}
        options={[
          { value: 'circle', label: 'Circle' },
          { value: 'ring', label: 'Ring' },
          { value: 'rect', label: 'Rectangle' },
        ]}
        onChange={(shape) => set({ shape }, 'shape')}
      />
      <div className="two-col">
        <NumberField
          label="Width"
          value={Math.round(layer.width)}
          min={2}
          max={4000}
          onChange={(width) => set({ width }, 'width')}
          suffix="px"
        />
        <NumberField
          label="Height"
          value={Math.round(layer.height)}
          min={2}
          max={4000}
          onChange={(height) => set({ height }, 'height')}
          suffix="px"
        />
      </div>
      <SquareSlider
        label="Thickness"
        min={0.5}
        max={80}
        step={0.5}
        value={layer.thickness}
        onChange={(thickness) => set({ thickness }, 'thickness')}
        format={(v) => `${v}px`}
      />
      <Toggle
        label="Filled"
        hint="Off turns a circle into an outline"
        checked={layer.fill}
        onChange={(fill) => set({ fill }, 'fill')}
      />
      <ColorField label="Color A" value={layer.color1} onChange={(color1) => set({ color1 }, 'c1')} />
      <ColorField label="Color B" value={layer.color2} onChange={(color2) => set({ color2 }, 'c2')} />
      <ColorField
        label="Glow color"
        value={layer.glowColor}
        onChange={(glowColor) => set({ glowColor }, 'glowColor')}
      />
      <SquareSlider
        label="Glow"
        min={0}
        max={3}
        step={0.01}
        value={layer.glow}
        onChange={(glow) => set({ glow }, 'glow')}
      />
    </>
  );
}

function RingControls({ layer, set }: { layer: SpectrumRingLayer; set: SetLayer }) {
  return (
    <>
      <SelectField
        label="Mode"
        value={layer.mode}
        options={[
          { value: 'bars', label: 'Bars' },
          { value: 'wave', label: 'Wave line' },
          { value: 'dots', label: 'Dots' },
        ]}
        onChange={(mode) => set({ mode }, 'mode')}
      />
      <SquareSlider
        label="Radius"
        min={40}
        max={900}
        value={layer.radius}
        onChange={(radius) => set({ radius }, 'radius')}
        format={(v) => `${v}px`}
      />
      <div className="two-col">
        <NumberField
          label="Bars"
          value={Math.round(layer.barCount)}
          min={8}
          max={320}
          onChange={(barCount) => set({ barCount }, 'bars')}
        />
        <NumberField
          label="Start len"
          value={Math.round(layer.baseLength)}
          min={0}
          max={300}
          onChange={(baseLength) => set({ baseLength }, 'base')}
          suffix="px"
        />
      </div>
      <SquareSlider
        label="Max length"
        min={5}
        max={400}
        value={layer.maxLength}
        onChange={(maxLength) => set({ maxLength }, 'max')}
        format={(v) => `${v}px`}
      />
      <SquareSlider
        label="Bar fill"
        min={0.08}
        max={1}
        step={0.01}
        value={layer.barFill}
        onChange={(barFill) => set({ barFill }, 'fill')}
        format={(v) => `${Math.round(v * 100)}%`}
      />
      <SquareSlider
        label="Rotation offset"
        min={-180}
        max={180}
        value={layer.angleOffset}
        onChange={(angleOffset) => set({ angleOffset }, 'angle')}
        format={(v) => `${v}°`}
      />
      <Toggle
        label="Reverse direction"
        checked={layer.reverse}
        onChange={(reverse) => set({ reverse }, 'reverse')}
      />
      <Toggle
        label="Fill spectrum"
        checked={!!layer.fill}
        onChange={(fill) => set({ fill }, 'fillMode')}
      />
      <ColorField label="Color A" value={layer.color1} onChange={(color1) => set({ color1 }, 'c1')} />
      <ColorField label="Color B" value={layer.color2} onChange={(color2) => set({ color2 }, 'c2')} />
      <ColorField
        label="Glow color"
        value={layer.glowColor}
        onChange={(glowColor) => set({ glowColor }, 'glowColor')}
      />
      <SquareSlider
        label="Glow"
        min={0}
        max={4}
        step={0.01}
        value={layer.glow}
        onChange={(glow) => set({ glow }, 'glow')}
      />
    </>
  );
}

function BarsControls({ layer, set }: { layer: SpectrumBarsLayer; set: SetLayer }) {
  return (
    <>
      <SelectField
        label="Anchor"
        value={layer.anchor}
        options={[
          { value: 'bottom', label: 'Grow up' },
          { value: 'top', label: 'Grow down' },
          { value: 'center', label: 'Center out' },
        ]}
        onChange={(anchor) => set({ anchor }, 'anchor')}
      />
      <div className="two-col">
        <NumberField
          label="Width"
          value={Math.round(layer.width)}
          min={40}
          max={4000}
          onChange={(width) => set({ width }, 'width')}
          suffix="px"
        />
        <NumberField
          label="Height"
          value={Math.round(layer.height)}
          min={10}
          max={2000}
          onChange={(height) => set({ height }, 'height')}
          suffix="px"
        />
      </div>
      <div className="two-col">
        <NumberField
          label="Bars"
          value={Math.round(layer.barCount)}
          min={8}
          max={256}
          onChange={(barCount) => set({ barCount }, 'bars')}
        />
        <NumberField
          label="Gap"
          value={layer.gap}
          min={0}
          max={1}
          step={0.01}
          onChange={(gap) => set({ gap }, 'gap')}
        />
      </div>
      <ColorField label="Color A" value={layer.color1} onChange={(color1) => set({ color1 }, 'c1')} />
      <ColorField label="Color B" value={layer.color2} onChange={(color2) => set({ color2 }, 'c2')} />
      <ColorField
        label="Glow color"
        value={layer.glowColor}
        onChange={(glowColor) => set({ glowColor }, 'glowColor')}
      />
      <SquareSlider
        label="Glow"
        min={0}
        max={4}
        step={0.01}
        value={layer.glow}
        onChange={(glow) => set({ glow }, 'glow')}
      />
      <Toggle
        label="Mirror"
        checked={layer.mirror}
        onChange={(mirror) => set({ mirror }, 'mirror')}
      />
    </>
  );
}

function ParticleControls({ layer, set }: { layer: ParticlesLayer; set: SetLayer }) {
  const imgRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <SelectField
        label="Motion"
        value={layer.mode}
        options={[
          { value: 'rush', label: 'Rush to camera' },
          { value: 'float', label: 'Float / drift' },
        ]}
        onChange={(mode) => set({ mode }, 'mode')}
      />
      <div className="two-col">
        <NumberField label="Count" value={Math.round(layer.count)} min={100} max={24000} step={100} onChange={(count) => set({ count }, 'count')} />
        <NumberField label="Size" value={layer.size} min={0.4} max={20} step={0.1} onChange={(size) => set({ size }, 'size')} />
      </div>
      <SquareSlider label="Speed" min={0} max={4} step={0.01} value={layer.speed} onChange={(speed) => set({ speed }, 'speed')} />
      <SquareSlider label="Direction (°)" min={0} max={360} step={1} value={layer.direction ?? 0} onChange={(direction) => set({ direction }, 'dir')} format={(v)=>`${Math.round(v)}°`} />
      <SquareSlider label="Direction random" min={0} max={1} step={0.01} value={layer.directionRandom ?? 1} onChange={(directionRandom) => set({ directionRandom }, 'dirRand')} />
      <SquareSlider label="Spread" min={0.2} max={5} step={0.01} value={layer.spread} onChange={(spread) => set({ spread }, 'spread')} />
      <SquareSlider label="Twinkle" min={0} max={1} step={0.01} value={layer.twinkle} onChange={(twinkle) => set({ twinkle }, 'twinkle')} />
      <SquareSlider label="Tail / trail" min={0} max={1} step={0.01} value={layer.tail ?? 0} onChange={(tail) => set({ tail }, 'tail')} />
      <ColorField label="Color A" value={layer.color1} onChange={(color1) => set({ color1 }, 'c1')} />
      <ColorField label="Color B" value={layer.color2} onChange={(color2) => set({ color2 }, 'c2')} />
      <SquareSlider label="Glow" min={0} max={3} step={0.01} value={layer.glow} onChange={(glow) => set({ glow }, 'glow')} />
      <Divider label="Beat reaction" />
      <SquareSlider label="Beat react" min={0} max={2} step={0.01} value={layer.beatReact ?? 0} onChange={(beatReact) => set({ beatReact }, 'beatReact')} />
      <SquareSlider label="Beat hue shift" min={0} max={2} step={0.01} value={layer.beatHue ?? 0} onChange={(beatHue) => set({ beatHue }, 'beatHue')} />
      <Divider label="Particle image" />
      <div className="two-col">
        <button className="btn btn--sm btn--ghost" onClick={() => imgRef.current?.click()}>Upload image</button>
        <button className="btn btn--sm btn--ghost" onClick={() => set({ imageSrc: null }, 'pimg')}>Remove image</button>
      </div>
      <input ref={imgRef} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
        const img = await fileToImage(f);
        set({ imageSrc: img.src }, 'pimg');
      }} />
      {layer.imageSrc ? <div style={{ fontSize: 11, color: '#9aa' }}>Custom particle image active.</div> : <div style={{ fontSize: 11, color: '#778' }}>No image - using glow particles.</div>}
    </>
  );
}

function BehaviorCard({
  behavior,
  index,
  onChange,
  onRemove,
}: {
  behavior: Behavior;
  index: number;
  onChange: (patch: Partial<Behavior>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="behavior">
      <div className="behavior__head">
        <span className="behavior__num">{String(index + 1).padStart(2, '0')}</span>
        <span className="behavior__title">
          {behaviorSourceLabel[behavior.source]}
          <em>→</em>
          {behaviorTargetLabel[behavior.target]}
        </span>
        <button className="icon-btn" onClick={onRemove} aria-label="Remove reaction">
          <X size={13} />
        </button>
      </div>
      <div className="two-col">
        <SelectField
          label="Source"
          value={behavior.source}
          options={sources}
          onChange={(source) => onChange({ source })}
        />
        <SelectField
          label="Target"
          value={behavior.target}
          options={targets}
          onChange={(target) => onChange({ target })}
        />
      </div>
      {behavior.source === 'band' ? (
        <SquareSlider
          label="Frequency band"
          min={0}
          max={63}
          value={behavior.band ?? 20}
          onChange={(band) => onChange({ band })}
          format={(v) => `Band ${v}`}
        />
      ) : null}
      <SquareSlider
        label="Amount"
        min={-1}
        max={1}
        step={0.01}
        value={behavior.amount}
        onChange={(amount) => onChange({ amount })}
        format={(v) => (v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2))}
      />
      <SquareSlider
        label="Smoothing"
        min={0}
        max={1}
        step={0.01}
        value={behavior.smoothing}
        onChange={(smoothing) => onChange({ smoothing })}
        format={(v) => (v < 0.15 ? 'Snappy' : v < 0.5 ? 'Balanced' : 'Smooth')}
      />
    </div>
  );
}
