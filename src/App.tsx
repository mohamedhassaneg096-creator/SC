import { useCallback, useEffect, useState } from 'react';
import {
  AudioLines,
  Clapperboard,
  FileText,
  FolderPlus,
  Pencil,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
  Wrench,
  Check,
  X,
} from 'lucide-react';
import type {
  AudioAssetInfo,
  DetailedToolProbe,
  ProjectRecord,
  ProjectState,
  ProviderStatus,
  ProviderTestResult,
  ReferenceProfile,
  ScriptBeat,
  ShotScene,
  StudioStage,
  ToolchainItem,
  TopicSuggestion,
  WordTimestamp,
} from './types/studio';
import {
  createEmptyProject,
  createInitialDemoProject,
  DEFAULT_REFERENCES,
  TOOLCHAIN_CATALOG,
} from './data/defaultData';
import {
  alignWordsToAudio,
  buildDeterministicStoryboard,
  formatTimecodeMs,
} from './utils/studioLogic';
import { CanvasPreview } from './components/CanvasPreview';
import { TimelinePanel } from './components/TimelinePanel';
import { TopicStage } from './components/TopicStage';
import { AudioStage } from './components/AudioStage';
import { VideoStage } from './components/VideoStage';
import { SettingsModal } from './components/SettingsModal';
import { ToolchainModal } from './components/ToolchainModal';
import { UpdatesModal } from './components/UpdatesModal';

const STORAGE_REFS_KEY = 'law_studio_references_v1';
const STORAGE_PREFS_KEY = 'law_studio_prefs_v1';
const STORAGE_UPDATES_KEY = 'law_studio_updates_v1';
const STORAGE_PROJECTS_KEY = 'law_studio_projects_v1';

const INITIAL_UNTESTED_PROBES: DetailedToolProbe[] = [
  { id: 'canvas-2d', name: 'Canvas 2D', category: 'browser', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد داخل المتصفح.' },
  { id: 'web-audio', name: 'Web Audio API', category: 'browser', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد داخل المتصفح.' },
  { id: 'media-recorder', name: 'MediaRecorder', category: 'browser', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد داخل المتصفح.' },
  { id: 'node', name: 'Node.js', category: 'system', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'npm', name: 'npm', category: 'system', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'git', name: 'Git', category: 'system', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'python3', name: 'Python 3', category: 'system', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'remotion', name: 'Remotion', category: 'engine', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'hyperframes', name: 'HyperFrames', category: 'engine', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'motion-canvas', name: 'Motion Canvas', category: 'engine', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'openmontage', name: 'OpenMontage', category: 'engine', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'gsap', name: 'GSAP', category: 'motion', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'motion', name: 'Motion / Anime.js', category: 'motion', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'roughjs', name: 'Rough.js', category: 'motion', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'threejs', name: 'Three.js / Lottie', category: 'motion', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'manim', name: 'Manim', category: 'motion', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'whisperx', name: 'WhisperX', category: 'audio', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'vibevoice-asr', name: 'VibeVoice / ASR', category: 'audio', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'auto-editor', name: 'Auto-Editor', category: 'audio', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'ffmpeg', name: 'FFmpeg', category: 'export', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'ffprobe', name: 'FFprobe', category: 'export', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
  { id: 'yt-dlp', name: 'yt-dlp', category: 'export', state: 'untested', installed: false, linked: false, detailArabic: 'لم يُفحص بعد على الجهاز.' },
];

function createProjectRecord(name: string, referenceId?: string): ProjectRecord {
  const now = new Date().toISOString();
  return {
    id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    createdAt: now,
    updatedAt: now,
    stage: 'topic',
    state: createEmptyProject(referenceId),
  };
}

function loadSavedReferences(): ReferenceProfile[] {
  try {
    const raw = localStorage.getItem(STORAGE_REFS_KEY);
    if (!raw) return DEFAULT_REFERENCES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // Fallback to defaults
  }
  return DEFAULT_REFERENCES;
}

function loadSavedProjects(): { projects: ProjectRecord[]; activeId: string } {
  try {
    const raw = localStorage.getItem(STORAGE_PROJECTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.projects) && parsed.projects.length > 0) {
        const sanitized: ProjectRecord[] = parsed.projects.map((p: ProjectRecord) => ({
          ...p,
          state: {
            ...p.state,
            audio: {
              ...p.state.audio,
              // Object URLs cannot survive page reloads
              objectUrl: null,
            },
          },
        }));
        const activeId = sanitized.some((p) => p.id === parsed.activeId)
          ? parsed.activeId
          : sanitized[0].id;
        return { projects: sanitized, activeId };
      }
    }
  } catch {
    // Ignore storage errors
  }
  const initial = createProjectRecord('مشروع جديد 1', DEFAULT_REFERENCES[0].id);
  return { projects: [initial], activeId: initial.id };
}

function probeBrowserCapabilities(): DetailedToolProbe[] {
  const canvasOk = (() => {
    try {
      const c = document.createElement('canvas');
      return Boolean(c.getContext && c.getContext('2d'));
    } catch {
      return false;
    }
  })();

  const audioCtxCtor =
    typeof window !== 'undefined' &&
    (window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  const webAudioOk = Boolean(audioCtxCtor);

  const mediaRecorderOk = typeof MediaRecorder !== 'undefined';

  return [
    {
      id: 'canvas-2d',
      name: 'Canvas 2D',
      category: 'browser',
      state: canvasOk ? 'connected' : 'missing',
      installed: canvasOk,
      linked: canvasOk,
      detailArabic: canvasOk
        ? 'متوفر داخل المتصفح ومربوط بمحرك المعاينة الكرتونية'
        : 'غير مدعوم في هذا المتصفح',
    },
    {
      id: 'web-audio',
      name: 'Web Audio API',
      category: 'browser',
      state: webAudioOk ? 'connected' : 'missing',
      installed: webAudioOk,
      linked: webAudioOk,
      detailArabic: webAudioOk
        ? 'متوفر لتحليل الموجة الصوتية ومحاذاة الكلمات'
        : 'غير مدعوم في هذا المتصفح',
    },
    {
      id: 'media-recorder',
      name: 'MediaRecorder',
      category: 'browser',
      state: mediaRecorderOk ? 'connected' : 'missing',
      installed: mediaRecorderOk,
      linked: mediaRecorderOk,
      detailArabic: mediaRecorderOk
        ? 'متوفر لتصدير فيديو WebM مباشرة من المتصفح'
        : 'غير مدعوم — يحتاج FFmpeg للتصدير المحلي',
      installHint: mediaRecorderOk ? undefined : 'استخدم Chrome / Edge أو FFmpeg المحلي',
    },
  ];
}

export default function App() {
  const [references, setReferences] = useState<ReferenceProfile[]>(() =>
    loadSavedReferences()
  );
  const [initialStore] = useState(() => loadSavedProjects());
  const [projects, setProjects] = useState<ProjectRecord[]>(initialStore.projects);
  const [activeProjectId, setActiveProjectId] = useState<string>(initialStore.activeId);

  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const [suggestions, setSuggestions] = useState<TopicSuggestion[]>([]);
  const [tools, setTools] = useState<ToolchainItem[]>(TOOLCHAIN_CATALOG);

  const [providerMode, setProviderMode] = useState<'google_ai_studio' | 'freellm_router'>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_PREFS_KEY) || '{}');
      return saved.providerMode === 'freellm_router' ? 'freellm_router' : 'google_ai_studio';
    } catch {
      return 'google_ai_studio';
    }
  });
  const [routingPolicy, setRoutingPolicy] = useState<'best_free_auto' | 'balanced_auto'>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_PREFS_KEY) || '{}');
      return saved.routingPolicy === 'balanced_auto' ? 'balanced_auto' : 'best_free_auto';
    } catch {
      return 'best_free_auto';
    }
  });
  const [freellmBaseUrl, setFreellmBaseUrl] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_PREFS_KEY) || '{}');
      return typeof saved.freellmBaseUrl === 'string' ? saved.freellmBaseUrl : '';
    } catch {
      return '';
    }
  });

  const [providerStatus, setProviderStatus] = useState<ProviderStatus | null>(null);
  const [providerTestResults, setProviderTestResults] = useState<
    Partial<Record<'google_ai_studio' | 'freellm_router', ProviderTestResult>>
  >({});
  const [testingProvider, setTestingProvider] = useState<
    'google_ai_studio' | 'freellm_router' | null
  >(null);

  const [detailedToolProbes, setDetailedToolProbes] = useState<DetailedToolProbe[]>(
    INITIAL_UNTESTED_PROBES
  );
  const [toolsProbedAt, setToolsProbedAt] = useState<string | null>(null);
  const [probingTools, setProbingTools] = useState(false);

  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toolchainOpen, setToolchainOpen] = useState(false);
  const [updatesOpen, setUpdatesOpen] = useState(false);

  const [githubRepo, setGithubRepo] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_UPDATES_KEY) || '{}');
      return typeof saved.repo === 'string' ? saved.repo : '';
    } catch {
      return '';
    }
  });
  const [githubBranch, setGithubBranch] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_UPDATES_KEY) || '{}');
      return typeof saved.branch === 'string' ? saved.branch : '';
    } catch {
      return '';
    }
  });

  const activeRecord =
    projects.find((p) => p.id === activeProjectId) || projects[0];
  const project = activeRecord.state;
  const stage = activeRecord.stage;
  const activeReference =
    references.find((r) => r.id === project.activeReferenceId) || references[0];
  const isProjectEmpty =
    !project.topic.trim() &&
    project.beats.length === 0 &&
    project.words.length === 0 &&
    project.scenes.length === 0;

  const updateActiveProjectState = useCallback(
    (updater: (prev: ProjectState) => ProjectState) => {
      setProjects((prev) =>
        prev.map((rec) =>
          rec.id === activeRecord.id
            ? {
                ...rec,
                updatedAt: new Date().toISOString(),
                state: updater(rec.state),
              }
            : rec
        )
      );
    },
    [activeRecord.id]
  );

  const setStage = useCallback(
    (nextStage: StudioStage) => {
      setProjects((prev) =>
        prev.map((rec) =>
          rec.id === activeRecord.id
            ? { ...rec, stage: nextStage, updatedAt: new Date().toISOString() }
            : rec
        )
      );
    },
    [activeRecord.id]
  );

  // Persist projects (strip heavy base64 / blob URLs)
  useEffect(() => {
    try {
      const serializable = projects.map((rec) => ({
        ...rec,
        state: {
          ...rec.state,
          audio: {
            ...rec.state.audio,
            objectUrl: null,
            base64Data: undefined,
          },
        },
      }));
      localStorage.setItem(
        STORAGE_PROJECTS_KEY,
        JSON.stringify({ projects: serializable, activeId: activeRecord.id })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [projects, activeRecord.id]);

  // Persist references & routing preferences locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_REFS_KEY, JSON.stringify(references));
    } catch {
      // Ignore quota errors
    }
  }, [references]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_PREFS_KEY,
        JSON.stringify({ providerMode, routingPolicy, freellmBaseUrl })
      );
    } catch {
      // Ignore quota errors
    }
  }, [providerMode, routingPolicy, freellmBaseUrl]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_UPDATES_KEY,
        JSON.stringify({ repo: githubRepo, branch: githubBranch })
      );
    } catch {
      // Ignore quota errors
    }
  }, [githubRepo, githubBranch]);

  const fetchHealth = useCallback(async (): Promise<ProviderStatus | null> => {
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data: ProviderStatus = await res.json();
        setProviderStatus(data);
        if (data.defaultFreellmBaseUrl) {
          setFreellmBaseUrl((prev) => prev || data.defaultFreellmBaseUrl || '');
        }
        return data;
      }
    } catch {
      // Ignore transient network errors
    }
    return null;
  }, []);

  useEffect(() => {
    fetchHealth();
  }, [fetchHealth]);

  const handleTestProvider = useCallback(
    async (mode: 'google_ai_studio' | 'freellm_router') => {
      setTestingProvider(mode);
      try {
        const res = await fetch('/api/providers/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            providerMode: mode,
            routingPolicy,
            baseUrl: freellmBaseUrl,
          }),
        });
        const data: ProviderTestResult = await res.json();
        setProviderTestResults((prev) => ({ ...prev, [mode]: data }));
      } catch (err) {
        setProviderTestResults((prev) => ({
          ...prev,
          [mode]: {
            providerMode: mode,
            state: 'link_error',
            testedAt: new Date().toISOString(),
            messageArabic: `تعذر الوصول لخادم الاختبار: ${err instanceof Error ? err.message : 'خطأ في الشبكة'}`,
          },
        }));
      } finally {
        setTestingProvider(null);
      }
    },
    [routingPolicy, freellmBaseUrl]
  );

  const handleRunFullToolProbe = useCallback(async () => {
    setProbingTools(true);
    const browserProbes = probeBrowserCapabilities();
    try {
      const res = await fetch('/api/tools/probe', { method: 'POST' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.probes)) {
        setDetailedToolProbes([...browserProbes, ...data.probes]);
        setToolsProbedAt(data.checkedAt || new Date().toISOString());
      } else {
        setDetailedToolProbes((prev) => [
          ...browserProbes,
          ...prev
            .filter((p) => p.category !== 'browser')
            .map((p) => ({
              ...p,
              state: 'link_error' as const,
              detailArabic: 'تعذر إتمام الفحص عبر الخادم.',
            })),
        ]);
        setToolsProbedAt(new Date().toISOString());
      }
    } catch {
      setDetailedToolProbes((prev) => [
        ...browserProbes,
        ...prev
          .filter((p) => p.category !== 'browser')
          .map((p) => ({
            ...p,
            state: 'link_error' as const,
            detailArabic: 'فشل الاتصال بخادم الفحص.',
          })),
      ]);
      setToolsProbedAt(new Date().toISOString());
    } finally {
      setProbingTools(false);
    }
  }, []);

  // Project Management Actions
  const handleCreateProject = () => {
    const nextNum = projects.length + 1;
    const record = createProjectRecord(`مشروع جديد ${nextNum}`, activeReference.id);
    setProjects((prev) => [record, ...prev]);
    setActiveProjectId(record.id);
    setCurrentTimeMs(0);
    setIsPlaying(false);
    setSelectedSceneId(null);
    setSuggestions([]);
  };

  const handleSelectProject = (id: string) => {
    const found = projects.find((p) => p.id === id);
    if (!found) return;
    setActiveProjectId(id);
    setCurrentTimeMs(0);
    setIsPlaying(false);
    setSelectedSceneId(found.state.scenes[0]?.id ?? null);
  };

  const handleCommitRename = () => {
    const trimmed = renameDraft.trim();
    if (renamingProjectId && trimmed) {
      setProjects((prev) =>
        prev.map((rec) =>
          rec.id === renamingProjectId
            ? { ...rec, name: trimmed, updatedAt: new Date().toISOString() }
            : rec
        )
      );
    }
    setRenamingProjectId(null);
  };

  const handleDeleteProject = (id: string) => {
    if (projects.length <= 1) {
      const fresh = createProjectRecord('مشروع جديد 1', activeReference.id);
      setProjects([fresh]);
      setActiveProjectId(fresh.id);
      setCurrentTimeMs(0);
      setIsPlaying(false);
      setSelectedSceneId(null);
      return;
    }
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (activeProjectId === id && next[0]) {
        setActiveProjectId(next[0].id);
        setSelectedSceneId(next[0].state.scenes[0]?.id ?? null);
        setCurrentTimeMs(0);
        setIsPlaying(false);
      }
      return next;
    });
  };

  const handleLoadOptionalDemo = () => {
    const demoState = createInitialDemoProject();
    setProjects((prev) =>
      prev.map((rec) =>
        rec.id === activeRecord.id
          ? {
              ...rec,
              name: 'مثال مرجعي (10 ث)',
              isDemo: true,
              stage: 'video',
              updatedAt: new Date().toISOString(),
              state: demoState,
            }
          : rec
      )
    );
    setCurrentTimeMs(1950);
    setSelectedSceneId(demoState.scenes[1]?.id ?? demoState.scenes[0]?.id ?? null);
    setIsPlaying(false);
  };

  const handleScriptGenerated = (beats: ScriptBeat[], plainTranscript: string) => {
    const estMs = Math.max(8000, project.targetDurationSec * 1000);
    const words = alignWordsToAudio(
      plainTranscript,
      estMs,
      project.audio.envelope,
      activeReference.narratorName
    );
    const scenes = buildDeterministicStoryboard(words, beats, estMs);

    updateActiveProjectState((prev) => ({
      ...prev,
      beats,
      rawTranscript: plainTranscript,
      words,
      scenes,
      audio: {
        ...prev.audio,
        durationMs: prev.audio.source === 'uploaded' ? prev.audio.durationMs : estMs,
      },
    }));
    if (scenes[0]) setSelectedSceneId(scenes[0].id);
  };

  const handleAudioUpdate = (audio: AudioAssetInfo) => {
    updateActiveProjectState((prev) => ({ ...prev, audio }));
  };

  const handleTranscriptUpdate = (raw: string, alignedWords: WordTimestamp[]) => {
    updateActiveProjectState((prev) => {
      const effectiveDuration =
        prev.audio.durationMs > 0
          ? prev.audio.durationMs
          : alignedWords.length > 0
            ? Math.max(3000, alignedWords[alignedWords.length - 1].endMs)
            : 0;
      const rebuilt =
        alignedWords.length > 0
          ? buildDeterministicStoryboard(alignedWords, prev.beats, effectiveDuration)
          : [];
      return {
        ...prev,
        rawTranscript: raw,
        words: alignedWords,
        scenes: rebuilt,
        audio:
          prev.audio.source === 'empty' && effectiveDuration > 0
            ? { ...prev.audio, durationMs: effectiveDuration }
            : prev.audio,
      };
    });
  };

  const handleWordsUpdate = (words: WordTimestamp[]) => {
    updateActiveProjectState((prev) => ({ ...prev, words }));
  };

  const handleScenesChange = (scenes: ShotScene[]) => {
    updateActiveProjectState((prev) => ({ ...prev, scenes }));
  };

  const handleUpdateReference = (updated: ReferenceProfile) => {
    setReferences((prev) =>
      prev.map((r) => (r.id === updated.id ? updated : r))
    );
  };

  const handleAddReference = (created: ReferenceProfile) => {
    setReferences((prev) => [...prev, created]);
  };

  const handleDeleteReference = (id: string) => {
    setReferences((prev) => {
      const next = prev.filter((r) => r.id !== id);
      if (project.activeReferenceId === id && next[0]) {
        updateActiveProjectState((p) => ({ ...p, activeReferenceId: next[0].id }));
      }
      return next.length > 0 ? next : prev;
    });
  };

  const handleToggleTool = (id: string) => {
    setTools((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, includedInPipeline: !t.includedInPipeline } : t
      )
    );
  };

  const sidebarSteps: Array<{
    id: StudioStage;
    num: string;
    title: string;
    meta: string;
    icon: typeof FileText;
  }> = [
    {
      id: 'topic',
      num: '01',
      title: 'اختيار الموضوع',
      meta: `${project.beats.length} مشاهد نصية · ${project.targetDurationSec} ث`,
      icon: FileText,
    },
    {
      id: 'audio',
      num: '02',
      title: 'الصوت والتفريغ',
      meta: `${formatTimecodeMs(project.audio.durationMs)} · ${project.words.length} كلمة`,
      icon: AudioLines,
    },
    {
      id: 'video',
      num: '03',
      title: 'إنشاء الفيديو',
      meta: `${project.scenes.length} لقطات · 30fps`,
      icon: Clapperboard,
    },
  ];

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-[#0B0F17] text-slate-100">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 sm:gap-6 border-b border-white/[0.08] bg-[#0B0F17]/95 px-3 sm:px-5 py-3 backdrop-blur-md">
        <div className="flex items-center gap-3 shrink-0">
          <div
            className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[#151922] font-display text-base font-black text-[#151922]"
            style={{ backgroundColor: activeReference.accentColor || '#f59e0b' }}
          >
            {activeReference.brandMark || 'لو'}
          </div>
          <span className="font-display text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
            لو ستوديو
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-400">
          <button
            type="button"
            onClick={() => setStage('topic')}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              stage === 'topic' ? 'text-amber-400 font-semibold' : 'hover:text-white'
            }`}
          >
            الموضوع والنص
          </button>
          <button
            type="button"
            onClick={() => setStage('audio')}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              stage === 'audio' ? 'text-amber-400 font-semibold' : 'hover:text-white'
            }`}
          >
            الصوت والتفريغ
          </button>
          <button
            type="button"
            onClick={() => setStage('video')}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              stage === 'video' ? 'text-amber-400 font-semibold' : 'hover:text-white'
            }`}
          >
            بناء الفيديو والتايم لاين
          </button>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setToolchainOpen(true)}
            aria-label="الأدوات والتثبيت"
            className="flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 sm:px-3 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <Wrench className="h-3.5 w-3.5 text-teal-400" />
            <span className="hidden sm:inline">الأدوات والتثبيت</span>
          </button>

          <button
            type="button"
            onClick={() => setUpdatesOpen(true)}
            aria-label="التحديثات"
            className="flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 sm:px-3 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden sm:inline">التحديثات</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-amber-500 px-3 sm:px-3.5 font-display text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>الإعدادات</span>
          </button>
        </div>
      </header>

      {/* Main Studio Shell */}
      <div className="flex flex-1 flex-col lg:flex-row">
        {/* Stacked Sidebar: Projects + 3 Stages */}
        <aside className="w-full shrink-0 border-b border-white/[0.08] bg-[#101622] p-4 lg:sticky lg:top-[61px] lg:h-[calc(100vh-61px)] lg:w-72 lg:overflow-y-auto lg:border-b-0 lg:border-l">
          {/* Projects Manager */}
          <div className="mb-5 pb-4 border-b border-white/[0.06]">
            <div className="mb-2.5 flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-slate-400">
                المشروع ({projects.length})
              </span>
              <button
                type="button"
                data-testid="new-project-btn"
                onClick={handleCreateProject}
                className="flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-bold text-amber-300 hover:bg-amber-500/20 whitespace-nowrap shrink-0"
              >
                <FolderPlus className="h-3 w-3" />
                <span>مشروع جديد</span>
              </button>
            </div>

            <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
              {projects.map((rec) => {
                const isActive = rec.id === activeRecord.id;
                const isRenaming = renamingProjectId === rec.id;

                return (
                  <div
                    key={rec.id}
                    className={`flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                      isActive
                        ? 'border-amber-500/50 bg-amber-500/10 text-white'
                        : 'border-white/[0.06] bg-[#131A26] text-slate-300 hover:border-white/15'
                    }`}
                  >
                    {isRenaming ? (
                      <div className="flex w-full items-center gap-1">
                        <input
                          type="text"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleCommitRename();
                            if (e.key === 'Escape') setRenamingProjectId(null);
                          }}
                          autoFocus
                          className="min-w-0 flex-1 rounded bg-[#0B0F17] px-2 py-0.5 text-xs text-white focus:outline-none border border-amber-500/50"
                        />
                        <button
                          type="button"
                          onClick={handleCommitRename}
                          aria-label="حفظ الاسم"
                          className="p-0.5 text-emerald-400 hover:text-emerald-300"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingProjectId(null)}
                          aria-label="إلغاء"
                          className="p-0.5 text-slate-400 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSelectProject(rec.id)}
                          className="min-w-0 flex-1 truncate text-right font-medium"
                        >
                          {rec.name}
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingProjectId(rec.id);
                              setRenameDraft(rec.name);
                            }}
                            aria-label="إعادة تسمية المشروع"
                            className="p-0.5 text-slate-500 hover:text-slate-200"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProject(rec.id)}
                            aria-label="حذف المشروع"
                            className="p-0.5 text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {isProjectEmpty && (
              <button
                type="button"
                data-testid="load-optional-demo-btn"
                onClick={handleLoadOptionalDemo}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#131A26] px-2.5 py-2 text-[11px] font-semibold text-slate-300 hover:border-teal-500/40 hover:text-teal-300 transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>تحميل مثال مرجعي (10 ث)</span>
              </button>
            )}
          </div>

          <div className="mb-3 px-1 text-xs font-semibold text-slate-500">
            مراحل بناء الفيديو
          </div>

          <div className="flex flex-col gap-2">
            {sidebarSteps.map((step) => {
              const Icon = step.icon;
              const active = stage === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setStage(step.id)}
                  className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 text-right transition-colors ${
                    active
                      ? 'border-amber-500/60 bg-amber-500/10 text-white'
                      : 'border-white/[0.06] bg-[#131A26] text-slate-300 hover:border-white/20 hover:text-white'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      active
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-[#0B0F17] text-slate-400'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-display text-sm font-bold">
                      <span className="font-mono text-xs opacity-60 tabular-nums">
                        {step.num}
                      </span>
                      <span className="truncate">{step.title}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums truncate">
                      {step.meta}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Reference Summary */}
          <div className="mt-6 border-t border-white/[0.06] pt-4 px-1">
            <div className="text-[11px] font-semibold text-slate-500">
              المرجع النشط
            </div>
            <p className="mt-1 font-display text-sm font-bold text-slate-200 truncate">
              {activeReference.name}
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              {activeReference.dialect} · قطع كل {activeReference.pacingSecPerShot} ث
            </p>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="mt-2 text-xs font-semibold text-amber-400 hover:text-amber-300"
            >
              تغيير المرجع أو فحص الأدوات والربط
            </button>
          </div>
        </aside>

        {/* Main Workspace Area */}
        <main className="min-w-0 flex-1 overflow-y-auto p-3 sm:p-6">
          <div className="mx-auto flex max-w-6xl flex-col gap-6">
            {stage === 'video' && (
              <>
                <CanvasPreview
                  scenes={project.scenes}
                  words={project.words}
                  audio={project.audio}
                  reference={activeReference}
                  currentTimeMs={currentTimeMs}
                  isPlaying={isPlaying}
                  onTimeChange={setCurrentTimeMs}
                  onPlayingChange={setIsPlaying}
                />
                <TimelinePanel
                  scenes={project.scenes}
                  words={project.words}
                  audio={project.audio}
                  currentTimeMs={currentTimeMs}
                  selectedSceneId={selectedSceneId}
                  onSeek={(ms) => {
                    setIsPlaying(false);
                    setCurrentTimeMs(ms);
                  }}
                  onSelectScene={setSelectedSceneId}
                />
                <VideoStage
                  scenes={project.scenes}
                  words={project.words}
                  totalDurationMs={project.audio.durationMs}
                  selectedSceneId={selectedSceneId}
                  activeReference={activeReference}
                  providerMode={providerMode}
                  routingPolicy={routingPolicy}
                  freellmBaseUrl={freellmBaseUrl}
                  onScenesChange={handleScenesChange}
                  onSelectScene={setSelectedSceneId}
                  onSeek={(ms) => {
                    setIsPlaying(false);
                    setCurrentTimeMs(ms);
                  }}
                />
              </>
            )}

            {stage === 'topic' && (
              <TopicStage
                topic={project.topic}
                targetDurationSec={project.targetDurationSec}
                beats={project.beats}
                suggestions={suggestions}
                activeReference={activeReference}
                providerMode={providerMode}
                routingPolicy={routingPolicy}
                freellmBaseUrl={freellmBaseUrl}
                onTopicChange={(t) => updateActiveProjectState((p) => ({ ...p, topic: t }))}
                onDurationChange={(sec) =>
                  updateActiveProjectState((p) => ({ ...p, targetDurationSec: sec }))
                }
                onSuggestionsChange={setSuggestions}
                onScriptGenerated={handleScriptGenerated}
                onNextStage={() => setStage('audio')}
              />
            )}

            {stage === 'audio' && (
              <>
                <AudioStage
                  audio={project.audio}
                  rawTranscript={project.rawTranscript}
                  words={project.words}
                  defaultNarrator={activeReference.narratorName}
                  currentTimeMs={currentTimeMs}
                  onAudioUpdate={handleAudioUpdate}
                  onTranscriptUpdate={handleTranscriptUpdate}
                  onWordsUpdate={handleWordsUpdate}
                  onSeek={(ms) => {
                    setIsPlaying(false);
                    setCurrentTimeMs(ms);
                  }}
                  onNextStage={() => setStage('video')}
                />
                <TimelinePanel
                  scenes={project.scenes}
                  words={project.words}
                  audio={project.audio}
                  currentTimeMs={currentTimeMs}
                  selectedSceneId={selectedSceneId}
                  onSeek={(ms) => {
                    setIsPlaying(false);
                    setCurrentTimeMs(ms);
                  }}
                  onSelectScene={setSelectedSceneId}
                />
              </>
            )}
          </div>
        </main>
      </div>

      {/* Settings, Live API Testing & Full Device Tool Inspection Modal */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        references={references}
        activeReferenceId={activeReference.id}
        providerMode={providerMode}
        routingPolicy={routingPolicy}
        freellmBaseUrl={freellmBaseUrl}
        providerStatus={providerStatus}
        providerTestResults={providerTestResults}
        testingProvider={testingProvider}
        detailedToolProbes={detailedToolProbes}
        toolsProbedAt={toolsProbedAt}
        probingTools={probingTools}
        onSelectReference={(id) =>
          updateActiveProjectState((p) => ({ ...p, activeReferenceId: id }))
        }
        onUpdateReference={handleUpdateReference}
        onAddReference={handleAddReference}
        onDeleteReference={handleDeleteReference}
        onProviderModeChange={setProviderMode}
        onRoutingPolicyChange={setRoutingPolicy}
        onFreellmBaseUrlChange={setFreellmBaseUrl}
        onTestProvider={handleTestProvider}
        onRunFullToolProbe={handleRunFullToolProbe}
        onRefreshHealth={fetchHealth}
      />

      {/* Toolchain & One-Click Desktop Install / Run Modal */}
      <ToolchainModal
        open={toolchainOpen}
        onClose={() => setToolchainOpen(false)}
        tools={tools}
        detailedToolProbes={detailedToolProbes}
        probingTools={probingTools}
        toolsProbedAt={toolsProbedAt}
        project={project}
        onToggleTool={handleToggleTool}
        onRunFullToolProbe={handleRunFullToolProbe}
      />

      {/* Smart GitHub Delta Updates Modal */}
      <UpdatesModal
        open={updatesOpen}
        onClose={() => setUpdatesOpen(false)}
        repoUrl={githubRepo}
        branch={githubBranch}
        onRepoChange={setGithubRepo}
        onBranchChange={setGithubBranch}
      />
    </div>
  );
}
