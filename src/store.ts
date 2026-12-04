import { create } from 'zustand';
import {
  type Behavior,
  type Layer,
  type Project,
  type ProjectBackground,
  type Template,
  uid,
} from './types';
import { cloneProject, templateById, TEMPLATES } from './engine/templates';
import { cloneLayer, createLayer, defaultDetectionSettings } from './layers';
import { loadProject } from './storage';

export type PreviewQuality = 'auto' | 'low' | 'medium' | 'high' | '360' | '480' | '720' | '1080' | '2160';

let lastHistoryKey = '';
let lastHistoryAt = 0;

function snapshot(project: Project): Project {
  return JSON.parse(JSON.stringify(project)) as Project;
}

function migrateSource(s: any): any {
  return s === 'treble' ? 'high' : s;
}

export function normalizeProject(project: Project): Project {
  const p = project as Project & { cameraShake?: Project['cameraShake'] };
  const cam = p.cameraShake ?? { enabled: false, source: 'kick', amount: 0.35, smoothing: 0.2 };
  const det = p.detection ?? defaultDetectionSettings();
  return {
    ...p,
    cameraShake: { ...cam, source: migrateSource(cam.source) },
    detection: det,
    layers: p.layers.map((layer) => {
      const behaviors = (layer.behaviors || []).map((b: any) => ({ ...b, source: migrateSource(b.source) }));
      if (layer.type === 'spectrumRing') {
        const r = layer as Layer & { fill?: boolean };
        return { ...r, fill: !!r.fill, behaviors } as Layer;
      }
      if (layer.type === 'particles') {
        const p = layer as any;
        return { ...p, behaviors, direction: p.direction ?? 0, directionRandom: p.directionRandom ?? 1, imageSrc: p.imageSrc ?? null, tail: p.tail ?? 0.2, beatReact: p.beatReact ?? 0.35, beatHue: p.beatHue ?? 0 } as Layer;
      }
      if (layer.type !== 'image') return { ...layer, behaviors } as Layer;
      const img = layer as Layer & {
        maskCircle?: boolean;
        maskShape?: 'none' | 'circle' | 'rect' | 'rounded' | 'diamond';
        maskSoftness?: number;
        maskRadius?: number;
      };
      const maskShape = img.maskShape ?? (img.maskCircle ? 'circle' : 'none');
      return {
        ...img,
        behaviors,
        maskCircle: !!img.maskCircle || maskShape === 'circle',
        maskShape,
        maskSoftness: typeof img.maskSoftness === 'number' ? img.maskSoftness : 0.02,
        maskRadius: typeof img.maskRadius === 'number' ? img.maskRadius : 0.18,
      } as Layer;
    }),
  };
}

function initialProject(): Project {
  const saved = loadProject();
  if (saved) {
    return normalizeProject({ ...saved, id: uid('prj') });
  }
  const t = templateById('trap-city') ?? TEMPLATES[0];
  return cloneProject(t.project, {
    name: 'Trap Nation Spectrum',
    templateId: 'trap-city',
  });
}

interface StudioState {
  project: Project;
  selectedId: string | null;
  playing: boolean;
  loop: boolean;
  quality: PreviewQuality;
  hasAudio: boolean;
  audioName: string;
  audioDuration: number;
  past: Project[];
  future: Project[];
  toast: string | null;

  selectLayer: (id: string | null) => void;
  applyTemplate: (template: Template) => void;
  newBlankProject: () => void;
  updateProjectMeta: (patch: Partial<Pick<Project, 'name' | 'designWidth' | 'designHeight' | 'templateId'>>) => void;
  updateBackground: (patch: Partial<ProjectBackground>) => void;
  updateCameraShake: (patch: Partial<Project['cameraShake']>) => void;
  updateDetection: (patch: Partial<import('./types').DetectionSettings>) => void;
  toggleWatermark: () => void;

  addLayer: (layer: Layer) => void;
  addLayerOfType: (type: Layer['type']) => void;
  updateLayer: (id: string, patch: Partial<Layer>, historyKey?: string) => void;
  removeLayer: (id: string) => void;
  duplicateLayer: (id: string) => void;
  moveLayer: (id: string, direction: 'up' | 'down') => void;
  reorderLayer: (from: number, to: number) => void;
  setLogo: (src: string) => void;

  addBehavior: (layerId: string) => void;
  updateBehavior: (layerId: string, behaviorId: string, patch: Partial<Behavior>) => void;
  removeBehavior: (layerId: string, behaviorId: string) => void;

  setPlaying: (playing: boolean) => void;
  setLoop: (loop: boolean) => void;
  setQuality: (quality: PreviewQuality) => void;
  setAudioMeta: (meta: { name: string; duration: number } | null) => void;
  undo: () => void;
  redo: () => void;
  clearToast: () => void;
  showToast: (message: string) => void;
}

function record(state: StudioState, key?: string) {
  const now = Date.now();
  if (key && key === lastHistoryKey && now - lastHistoryAt < 800) {
    lastHistoryAt = now;
    return state.past;
  }
  lastHistoryKey = key ?? uid('h');
  lastHistoryAt = now;
  const past = [...state.past, snapshot(state.project)];
  if (past.length > 60) past.shift();
  return past;
}

export const useStudio = create<StudioState>((set, get) => ({
  project: initialProject(),
  selectedId: null,
  playing: false,
  loop: true,
  quality: 'auto',
  hasAudio: false,
  audioName: '',
  audioDuration: 0,
  past: [],
  future: [],
  toast: null,

  selectLayer: (id) => set({ selectedId: id }),

  applyTemplate: (template) => {
    const project = cloneProject(template.project, {
      name: template.name,
      templateId: template.id,
    });
    set((state) => ({
      project,
      selectedId: null,
      playing: false,
      past: [...state.past, snapshot(state.project)].slice(-60),
      future: [],
      toast: `Template loaded — ${template.name}`,
    }));
  },

  newBlankProject: () => {
    const template = templateById('blank') ?? TEMPLATES[TEMPLATES.length - 1];
    const project = cloneProject(template.project, {
      name: 'Untitled visual',
      templateId: 'blank',
      layers: [],
    });
    set((state) => ({
      project,
      selectedId: null,
      playing: false,
      past: [...state.past, snapshot(state.project)].slice(-60),
      future: [],
      toast: 'Blank project created',
    }));
  },

  updateProjectMeta: (patch) =>
    set((state) => ({
      project: { ...state.project, ...patch },
      past: record(state, 'meta'),
      future: [],
    })),

  updateBackground: (patch) =>
    set((state) => ({
      project: {
        ...state.project,
        background: { ...state.project.background, ...patch },
      },
      past: record(state, 'bg'),
      future: [],
    })),

  updateCameraShake: (patch) =>
    set((state) => ({
      project: {
        ...state.project,
        cameraShake: { ...state.project.cameraShake, ...patch },
      },
      past: record(state, 'shake'),
      future: [],
    })),

  updateDetection: (patch) =>
    set((state) => {
      const det = state.project.detection ?? defaultDetectionSettings();
      const next: any = { ...det, ...patch };
      for (const k of ['kick','bass','snare','low','mid','high'] as const) {
        if ((patch as any)[k]) next[k] = { ...det[k], ...(patch as any)[k] };
      }
      return {
        project: { ...state.project, detection: next },
        past: record(state, 'detect'),
        future: [],
      };
    }),

  toggleWatermark: () =>
    set((state) => ({
      project: { ...state.project, watermark: !state.project.watermark },
      past: record(state),
      future: [],
    })),

  addLayer: (layer) =>
    set((state) => ({
      project: { ...state.project, layers: [...state.project.layers, layer] },
      selectedId: layer.id,
      past: record(state),
      future: [],
    })),

  addLayerOfType: (type) => {
    const layer = createLayer(type);
    get().addLayer(layer);
  },

  updateLayer: (id, patch, historyKey) =>
    set((state) => ({
      project: {
        ...state.project,
        layers: state.project.layers.map((layer) =>
          layer.id === id ? ({ ...layer, ...patch } as Layer) : layer,
        ),
      },
      past: record(state, historyKey ? `${id}:${historyKey}` : undefined),
      future: [],
    })),

  removeLayer: (id) =>
    set((state) => ({
      project: {
        ...state.project,
        layers: state.project.layers.filter((layer) => layer.id !== id),
      },
      selectedId: state.selectedId === id ? null : state.selectedId,
      past: record(state),
      future: [],
    })),

  duplicateLayer: (id) => {
    const state = get();
    const layer = state.project.layers.find((l) => l.id === id);
    if (!layer) return;
    const copy = cloneLayer(layer);
    copy.y += 40;
    copy.x += 40;
    set({
      project: { ...state.project, layers: [...state.project.layers, copy] },
      selectedId: copy.id,
      past: record(state),
      future: [],
    });
  },

  moveLayer: (id, direction) =>
    set((state) => {
      const layers = [...state.project.layers];
      const index = layers.findIndex((l) => l.id === id);
      if (index < 0) return state;
      const target = direction === 'up' ? index + 1 : index - 1;
      if (target < 0 || target >= layers.length) return state;
      const [item] = layers.splice(index, 1);
      layers.splice(target, 0, item);
      return {
        project: { ...state.project, layers },
        past: record(state),
        future: [],
      };
    }),

  reorderLayer: (from, to) =>
    set((state) => {
      const layers = [...state.project.layers];
      if (from < 0 || from >= layers.length || to < 0 || to >= layers.length) return state;
      const [item] = layers.splice(from, 1);
      layers.splice(to, 0, item);
      return {
        project: { ...state.project, layers },
        past: record(state),
        future: [],
      };
    }),

  setLogo: (src) =>
    set((state) => {
      const logoLayers = state.project.layers.filter(
        (l) => l.type === 'image' && l.role === 'logo',
      );
      let layers: Layer[];
      if (logoLayers.length) {
        layers = state.project.layers.map((l) =>
          l.type === 'image' && l.role === 'logo' ? { ...l, src } : l,
        );
      } else {
        const created = createLayer('image');
        if (created.type === 'image') {
          created.src = src;
          created.role = 'logo';
          created.maskCircle = true;
          created.maskShape = 'circle';
          created.name = 'Logo';
        }
        layers = [...state.project.layers, created];
      }
      return {
        project: { ...state.project, layers },
        past: record(state),
        future: [],
      };
    }),

  addBehavior: (layerId) =>
    set((state) => ({
      project: {
        ...state.project,
        layers: state.project.layers.map((layer) =>
          layer.id === layerId
            ? {
                ...layer,
                behaviors: [
                  ...layer.behaviors,
                  {
                    id: uid('bh'),
                    source: 'bass',
                    target: layer.type === 'spectrumRing' || layer.type === 'spectrumBars' || layer.type === 'particles' ? 'intensity' : 'scale',
                    amount: 0.15,
                    smoothing: 0.5,
                  },
                ],
              }
            : layer,
        ),
      },
      past: record(state),
      future: [],
    })),

  updateBehavior: (layerId, behaviorId, patch) =>
    set((state) => ({
      project: {
        ...state.project,
        layers: state.project.layers.map((layer) =>
          layer.id === layerId
            ? {
                ...layer,
                behaviors: layer.behaviors.map((b) =>
                  b.id === behaviorId ? { ...b, ...patch } : b,
                ),
              }
            : layer,
        ),
      },
      past: record(state, `bh:${behaviorId}`),
      future: [],
    })),

  removeBehavior: (layerId, behaviorId) =>
    set((state) => ({
      project: {
        ...state.project,
        layers: state.project.layers.map((layer) =>
          layer.id === layerId
            ? { ...layer, behaviors: layer.behaviors.filter((b) => b.id !== behaviorId) }
            : layer,
        ),
      },
      past: record(state),
      future: [],
    })),

  setPlaying: (playing) => set({ playing }),
  setLoop: (loop) => set({ loop }),
  setQuality: (quality) => set({ quality }),
  setAudioMeta: (meta) =>
    set(
      meta
        ? { hasAudio: true, audioName: meta.name, audioDuration: meta.duration }
        : { hasAudio: false, audioName: '', audioDuration: 0 },
    ),

  undo: () =>
    set((state) => {
      if (!state.past.length) return state;
      const past = [...state.past];
      const project = past.pop()!;
      return {
        project,
        future: [snapshot(state.project), ...state.future].slice(0, 60),
        past,
        selectedId: project.layers.some((l) => l.id === state.selectedId)
          ? state.selectedId
          : null,
        toast: 'Undo',
      };
    }),

  redo: () =>
    set((state) => {
      if (!state.future.length) return state;
      const future = [...state.future];
      const project = future.shift()!;
      return {
        project,
        past: [...state.past, snapshot(state.project)].slice(-60),
        future,
        selectedId: project.layers.some((l) => l.id === state.selectedId)
          ? state.selectedId
          : null,
        toast: 'Redo',
      };
    }),

  clearToast: () => set({ toast: null }),
  showToast: (message) => set({ toast: message }),
}));

export const allTemplates = TEMPLATES;
