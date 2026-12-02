import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Download,
  FolderOpen,
  Keyboard,
  PanelLeft,
  PanelRight,
  Redo2,
  Save,
  Share2,
  Undo2,
} from 'lucide-react';
import { LayerPanel } from './LayerPanel';
import { Inspector } from './Inspector';
import { PreviewCanvas } from './PreviewCanvas';
import { Transport } from './Transport';
import { ExportDialog } from './ExportDialog';
import { Brand } from './Brand';
import { useStudio, normalizeProject } from '../store';
import { audioEngine, fileToImage } from '../engine/media';
import { renderDemoTrack } from '../audio/synth';
import { saveProject } from '../storage';
import { findLogoLayer, imageFromFile } from '../layers';
import { publishTemplate } from '../api';
import { generateThumbnail } from '../thumbnail';
import { UserAuth } from './UserAuth';
import { useUser } from '../userStore';

export function StudioPage() {
  const [exportOpen, setExportOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishForm, setPublishForm] = useState({ name: '', creator: '', description: '' });
  const [audioBusy, setAudioBusy] = useState(false);
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const toast = useStudio((s) => s.toast);
  const undo = useStudio((s) => s.undo);
  const redo = useStudio((s) => s.redo);
  const past = useStudio((s) => s.past);
  const future = useStudio((s) => s.future);
  const project = useStudio((s) => s.project);
  const setAudioMeta = useStudio((s) => s.setAudioMeta);
  const setLogo = useStudio((s) => s.setLogo);
  const setPlaying = useStudio((s) => s.setPlaying);
  const showToast = useStudio((s) => s.showToast);
  const clearToast = useStudio((s) => s.clearToast);
  const user = useUser((s) => s.user);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    document.title = `${project.name} - DD PROD VISUALS`;
  }, [project.name]);

  useEffect(() => {
    if (project.detection) audioEngine.setDetection(project.detection);
  }, [project.detection]);

  useEffect(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      saveProject(project);
      setSavedAt(Date.now());
    }, 700);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [project]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => clearToast(), 2600);
    return () => window.clearTimeout(id);
  }, [toast, clearToast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if (e.code === 'Space') {
        e.preventDefault();
        const state = useStudio.getState();
        if (state.hasAudio) {
          if (state.playing) {
            audioEngine.pause();
            state.setPlaying(false);
          } else {
            void audioEngine.play(audioEngine.getTime()).then(() => state.setPlaying(true));
          }
        }
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const state = useStudio.getState();
        if (state.selectedId) state.removeLayer(state.selectedId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const handleAudio = useCallback(
    async (file: File) => {
      setAudioBusy(true);
      try {
        const loaded = await audioEngine.loadFile(file);
        setAudioMeta({ name: loaded.name, duration: loaded.duration });
        setPlaying(false);
        showToast(`Loaded ${loaded.name}`);
      } catch {
        showToast('Could not decode that audio file');
      } finally {
        setAudioBusy(false);
      }
    },
    [setAudioMeta, setPlaying, showToast],
  );

  const handleDemo = useCallback(async () => {
    setAudioBusy(true);
    try {
      const buffer = await renderDemoTrack();
      audioEngine.setBuffer(buffer, 'DD Demo Beat');
      setAudioMeta({ name: 'DD Demo Beat', duration: buffer.duration });
      setPlaying(false);
      showToast('Demo beat generated — press play');
    } catch {
      showToast('Could not generate the demo beat');
    } finally {
      setAudioBusy(false);
    }
  }, [setAudioMeta, setPlaying, showToast]);

  const handleLogo = useCallback(
    async (file: File) => {
      try {
        const img = await fileToImage(file, 1600);
        const existing = findLogoLayer(useStudio.getState().project);
        if (existing) {
          setLogo(img.src);
          showToast('Logo replaced');
        } else {
          const layer = imageFromFile(img.src, img.width, img.height, true);
          layer.x = 0;
          layer.y = 0;
          useStudio.getState().addLayer(layer);
          showToast('Logo added');
        }
      } catch {
        showToast('Could not read that image');
      }
    },
    [setLogo, showToast],
  );

  const downloadProject = useCallback(() => {
    const p = useStudio.getState().project;
    const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(p.name || 'dd-prod-visuals').replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.ddpv.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Project file downloaded');
  }, [showToast]);

  const openProjectFile = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const p = JSON.parse(text);
      if (!p || !Array.isArray(p.layers) || !p.designWidth) throw new Error('Invalid project file');
      const normalized = normalizeProject({ ...p, id: `prj_${Date.now().toString(36)}` });
      useStudio.setState((s) => ({
        project: normalized,
        past: [...s.past, JSON.parse(JSON.stringify(s.project))].slice(-60),
        future: [],
        selectedId: null,
        toast: `Project loaded — ${normalized.name || 'Untitled'}`,
      }));
    } catch {
      showToast('Could not open project file');
    }
  }, [showToast]);

  const submitPublish = useCallback(async () => {
    if (!publishForm.name.trim() || !publishForm.creator.trim()) {
      showToast('Template name and creator are required');
      return;
    }
    setPublishBusy(true);
    try {
      const p = useStudio.getState().project;
      const thumbnail = await generateThumbnail(p);
      await publishTemplate({ name: publishForm.name.trim(), creator: publishForm.creator.trim(), description: publishForm.description.trim(), project: p, thumbnail });
      setPublishOpen(false);
      setPublishForm({ name: '', creator: '', description: '' });
      showToast('Template submitted for admin approval');
    } catch (e: any) {
      showToast(e.message || 'Publish failed');
    } finally {
      setPublishBusy(false);
    }
  }, [publishForm, showToast]);

  return (
    <div className="studio">
      <header className="studio-header">
        <div className="studio-header__left">
          <a className="icon-btn" href="#/" title="Back to home">
            <ArrowLeft size={16} />
          </a>
          <Brand href="#/" />
          <span className="studio-header__divider" />
          <button className="icon-btn" onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)">
            <Undo2 size={15} />
          </button>
          <button
            className="icon-btn"
            onClick={redo}
            disabled={!future.length}
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 size={15} />
          </button>
        </div>
        <div className="studio-header__project">
          <span className="studio-header__label">PROJECT</span>
          <span className="studio-header__name">{project.name}</span>
          <span className="studio-header__saved">
            <Save size={11} />
            {savedAt ? 'saved' : 'autosave on'}
          </span>
        </div>
        <div className="studio-header__right">
          <span className="studio-header__template">
            <i style={{ background: project.background.color3 }} />
            {project.templateId === 'blank' ? 'Custom scene' : project.templateId.replace(/-/g, ' ')}
          </span>
          <button className="icon-btn" title="Download project file" onClick={downloadProject}><Save size={15} /></button>
          <label className="icon-btn" title="Open project file" style={{ cursor: 'pointer' }}>
            <FolderOpen size={15} />
            <input type="file" accept=".json,.ddpv,.ddpv.json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void openProjectFile(f); e.currentTarget.value = ''; }} />
          </label>
          <button className="icon-btn" title={user ? 'Publish template' : 'Login to publish template'} onClick={() => { if (!user) { showToast('Login required to publish templates'); return; } setPublishForm({ name: project.name, creator: user.username, description: '' }); setPublishOpen(true); }}><Share2 size={15} /></button>
          <UserAuth />
          <button
            className="icon-btn studio-header__panel-btn"
            onClick={() => setLeftOpen((v) => !v)}
            title="Toggle layers"
          >
            <PanelLeft size={15} />
          </button>
          <button
            className="icon-btn studio-header__panel-btn"
            onClick={() => setRightOpen((v) => !v)}
            title="Toggle inspector"
          >
            <PanelRight size={15} />
          </button>
          <button className="btn btn--sm" onClick={() => setExportOpen(true)}>
            <Download size={14} />
            Export
          </button>
        </div>
      </header>

      <div className="studio-body">
        <div className={`studio-left ${leftOpen ? 'is-open' : ''}`}>
          <LayerPanel
            onUploadAudio={(file) => void handleAudio(file)}
            onDemoTrack={() => void handleDemo()}
            onLogoUpload={(file) => void handleLogo(file)}
            audioBusy={audioBusy}
            onClose={() => setLeftOpen(false)}
          />
        </div>
        <div className="studio-main">
          <PreviewCanvas onOpenExport={() => setExportOpen(true)} />
          <Transport />
        </div>
        <div className={`studio-right ${rightOpen ? 'is-open' : ''}`}>
          <Inspector onClose={() => setRightOpen(false)} />
        </div>
      </div>

      <div className="studio-statusbar">
        <div className="studio-statusbar__left">
          <span>
            <Keyboard size={12} /> Space play · Ctrl/⌘+Z undo · Del remove
          </span>
        </div>
        <div className="studio-statusbar__right">
          <button className="status-chip" onClick={() => setExportOpen(true)}>
            <ChevronDown size={11} /> {project.designWidth}×{project.designHeight} canvas
          </button>
          <span className="status-chip">WEBGL2</span>
          <span className="status-chip">REALTIME</span>
        </div>
      </div>

      {exportOpen ? <ExportDialog onClose={() => setExportOpen(false)} /> : null}
      {publishOpen ? (
        <div className="modal-backdrop" onClick={() => !publishBusy && setPublishOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>Publish Template</h2>
            <p className="modal-sub">Submit your template for admin approval. Once approved, it appears in the template gallery.</p>
            <label className="field"><span>Template name</span><input value={publishForm.name} onChange={e => setPublishForm({ ...publishForm, name: e.target.value })} /></label>
            <label className="field"><span>Creator name</span><input value={publishForm.creator} onChange={e => setPublishForm({ ...publishForm, creator: e.target.value })} placeholder="Your name" /></label>
            <label className="field"><span>Description</span><input value={publishForm.description} onChange={e => setPublishForm({ ...publishForm, description: e.target.value })} placeholder="Short description" /></label>
            <div className="modal-actions">
              <button className="btn btn--ghost" onClick={() => setPublishOpen(false)} disabled={publishBusy}>Cancel</button>
              <button className="btn" onClick={() => void submitPublish()} disabled={publishBusy}>{publishBusy ? 'Publishing...' : 'Submit for Approval'}</button>
            </div>
          </div>
        </div>
      ) : null}
      {toast ? (
        <div className="toast" role="status">
          <i />
          {toast}
        </div>
      ) : null}
    </div>
  );
}
