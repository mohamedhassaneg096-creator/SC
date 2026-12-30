import { useCallback, useEffect, useState } from 'react';
import {
  AudioLines,
  Clapperboard,
  FileText,
  RefreshCw,
  Settings,
  Wrench,
} from 'lucide-react';
import type {
  AudioAssetInfo,
  ProjectState,
  ProviderStatus,
  ReferenceProfile,
  ScriptBeat,
  ShotScene,
  StudioStage,
  ToolchainItem,
  TopicSuggestion,
  WordTimestamp,
} from './types/studio';
import {
  createInitialDemoProject,
  DEFAULT_REFERENCES,
  INITIAL_TOPIC_SUGGESTIONS,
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

export default function App() {
  const [stage, setStage] = useState<StudioStage>('video');
  const [references, setReferences] = useState<ReferenceProfile[]>(() =>
    loadSavedReferences()
  );
  const [project, setProject] = useState<ProjectState>(() =>
    createInitialDemoProject()
  );
  const [suggestions, setSuggestions] = useState<TopicSuggestion[]>(
    INITIAL_TOPIC_SUGGESTIONS
  );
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

  const [providerStatus, setProviderStatus] = useState<ProviderStatus | null>(null);
  const [currentTimeMs, setCurrentTimeMs] = useState(1950);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>('scene-2');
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

  const activeReference =
    references.find((r) => r.id === project.activeReferenceId) || references[0];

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
        JSON.stringify({ providerMode, routingPolicy })
      );
    } catch {
      // Ignore quota errors
    }
  }, [providerMode, routingPolicy]);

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

  const handleScriptGenerated = (beats: ScriptBeat[], plainTranscript: string) => {
    const estMs = Math.max(8000, project.targetDurationSec * 1000);
    const words = alignWordsToAudio(
      plainTranscript,
      estMs,
      project.audio.envelope,
      activeReference.narratorName
    );
    const scenes = buildDeterministicStoryboard(words, beats, estMs);

    setProject((prev) => ({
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
    setProject((prev) => ({ ...prev, audio }));
  };

  const handleTranscriptUpdate = (raw: string, alignedWords: WordTimestamp[]) => {
    setProject((prev) => {
      const rebuilt =
        alignedWords.length > 0
          ? buildDeterministicStoryboard(alignedWords, prev.beats, prev.audio.durationMs)
          : prev.scenes;
      return {
        ...prev,
        rawTranscript: raw,
        words: alignedWords,
        scenes: rebuilt.length > 0 ? rebuilt : prev.scenes,
      };
    });
  };

  const handleWordsUpdate = (words: WordTimestamp[]) => {
    setProject((prev) => ({ ...prev, words }));
  };

  const handleScenesChange = (scenes: ShotScene[]) => {
    setProject((prev) => ({ ...prev, scenes }));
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
        setProject((p) => ({ ...p, activeReferenceId: next[0].id }));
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
            <span className="hidden sm:inline">والمرجع</span>
          </button>
        </div>
      </header>

      {/* Main Studio Shell: Stacked Sidebar (RTL right) + Main Workspace */}
      <div className="flex flex-1 flex-col lg:flex-row">
        {/* Stacked 3-Stage Sidebar matching user request */}
        <aside className="w-full shrink-0 border-b border-white/[0.08] bg-[#101622] p-4 lg:sticky lg:top-[61px] lg:h-[calc(100vh-61px)] lg:w-72 lg:overflow-y-auto lg:border-b-0 lg:border-l">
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
              تغيير المرجع أو استعراض الفيديو المرجعي
            </button>
          </div>
        </aside>

        {/* Main Workspace Area */}
        <main className="min-w-0 flex-1 overflow-y-auto p-3 sm:p-6">
          <div className="mx-auto flex max-w-6xl flex-col gap-6">
            {/* Persistent Live Video Monitor & Timeline on Video stage (and compact preview when adjusting audio/timing) */}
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
                onTopicChange={(t) => setProject((p) => ({ ...p, topic: t }))}
                onDurationChange={(sec) =>
                  setProject((p) => ({ ...p, targetDurationSec: sec }))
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

      {/* Settings & Reference Studio Modal */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        references={references}
        activeReferenceId={activeReference.id}
        providerMode={providerMode}
        routingPolicy={routingPolicy}
        providerStatus={providerStatus}
        onSelectReference={(id) =>
          setProject((p) => ({ ...p, activeReferenceId: id }))
        }
        onUpdateReference={handleUpdateReference}
        onAddReference={handleAddReference}
        onDeleteReference={handleDeleteReference}
        onProviderModeChange={setProviderMode}
        onRoutingPolicyChange={setRoutingPolicy}
      />

      {/* Toolchain & One-Click Desktop Install / Run Modal */}
      <ToolchainModal
        open={toolchainOpen}
        onClose={() => setToolchainOpen(false)}
        tools={tools}
        providerStatus={providerStatus}
        project={project}
        onToggleTool={handleToggleTool}
        onRefreshHealth={fetchHealth}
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
