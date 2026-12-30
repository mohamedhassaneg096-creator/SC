import { useState } from 'react';
import { Loader2, RefreshCw, Sparkles } from 'lucide-react';
import type {
  CameraMotion,
  ReferenceProfile,
  SceneTemplate,
  ShotScene,
  WordTimestamp,
} from '../types/studio';
import {
  buildDeterministicStoryboard,
  formatTimecodeMs,
  templateLabelArabic,
} from '../utils/studioLogic';

interface VideoStageProps {
  scenes: ShotScene[];
  words: WordTimestamp[];
  totalDurationMs: number;
  selectedSceneId: string | null;
  activeReference: ReferenceProfile;
  providerMode: 'google_ai_studio' | 'freellm_router';
  routingPolicy: 'best_free_auto' | 'balanced_auto';
  freellmBaseUrl?: string;
  onScenesChange: (scenes: ShotScene[]) => void;
  onSelectScene: (id: string) => void;
  onSeek: (ms: number) => void;
}

const TEMPLATE_OPTIONS: SceneTemplate[] = [
  'bedroom_dialogue',
  'whatsapp_scroll',
  'split_phones',
  'bank_popup',
  'office_exterior',
  'boss_car',
];

const CAMERA_OPTIONS: Array<{ value: CameraMotion; label: string }> = [
  { value: 'zoom_in', label: 'تقريب سينمائي' },
  { value: 'zoom_out', label: 'إبعاد الكادر' },
  { value: 'pan_left', label: 'سحب يسار' },
  { value: 'pan_right', label: 'سحب يمين' },
  { value: 'shake_pop', label: 'ارتداد درامي' },
  { value: 'static_hold', label: 'ثبات' },
];

export function VideoStage({
  scenes,
  words,
  totalDurationMs,
  selectedSceneId,
  activeReference,
  providerMode,
  routingPolicy,
  freellmBaseUrl = '',
  onScenesChange,
  onSelectScene,
  onSeek,
}: VideoStageProps) {
  const [generating, setGenerating] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedScene =
    scenes.find((s) => s.id === selectedSceneId) || scenes[0] || null;

  const handleAutoBuildAI = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (words.length === 0) {
      setErrorMsg('أضف النص المفرّغ أولاً في مرحلة الصوت والتفريغ.');
      return;
    }
    setGenerating(true);
    try {
      const res = await fetch('/api/generate-storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          words,
          totalDurationMs,
          referenceStyle: activeReference.writingStyleRules,
          providerMode,
          routingPolicy,
          baseUrl: freellmBaseUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر توليد خطة المشاهد');
      if (Array.isArray(data.scenes) && data.scenes.length > 0) {
        onScenesChange(data.scenes);
        onSelectScene(data.scenes[0].id);
        onSeek(0);
        setStatusMsg(
          `تم إخراج ${data.scenes.length} مشاهد متزامنة بدقة عبر ${data.modelUsed}.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر بناء المشاهد');
    } finally {
      setGenerating(false);
    }
  };

  const handleQuickLocalRebuild = () => {
    setErrorMsg(null);
    const built = buildDeterministicStoryboard(words, [], totalDurationMs);
    if (built.length === 0) {
      setErrorMsg('لا توجد كلمات مفرّغة لبناء المشاهد.');
      return;
    }
    onScenesChange(built);
    onSelectScene(built[0].id);
    onSeek(0);
    setStatusMsg(`تمت إعادة توزيع ${built.length} مشاهد سريعاً وفق إيقاع المرجع.`);
  };

  const updateSelected = (patch: Partial<ShotScene>) => {
    if (!selectedScene) return;
    onScenesChange(
      scenes.map((s) => (s.id === selectedScene.id ? { ...s, ...patch } : s))
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-white">
            03. إخراج المشاهد وبناء الفيديو
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            عدّل القالب أو حركة الكاميرا لأي لقطة وشاهد التحديث فوراً على شاشة المعاينة والتايم لاين.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleQuickLocalRebuild}
            className="flex h-9 items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>توزيع فوري</span>
          </button>

          <button
            type="button"
            onClick={handleAutoBuildAI}
            disabled={generating}
            className="flex h-9 items-center gap-2 rounded-lg bg-amber-500 px-4 font-display text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {generating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>إخراج ذكي للمشاهد</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <p className="rounded-lg bg-teal-500/10 border border-teal-400/30 px-3.5 py-2 text-xs text-teal-200">
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2 text-xs text-rose-200">
          {errorMsg}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Shot List */}
        <div className="lg:col-span-5 flex flex-col gap-2 rounded-xl border border-white/[0.08] bg-[#131A26] p-4 max-h-80 overflow-y-auto">
          <h3 className="mb-1 text-xs font-semibold text-slate-400">
            قائمة اللقطات ({scenes.length})
          </h3>
          {scenes.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              لا توجد لقطات بعد. أضف نصاً في المرحلة 01 أو 02 ثم اضغط «توزيع فوري» أو «إخراج ذكي للمشاهد».
            </p>
          ) : (
            scenes.map((scene, idx) => {
              const active = selectedScene?.id === scene.id;
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => {
                    onSelectScene(scene.id);
                    onSeek(scene.startMs + 80);
                  }}
                  className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-right transition-colors ${
                    active
                      ? 'border-amber-500/70 bg-amber-500/10'
                      : 'border-white/[0.06] bg-[#0B0F17] hover:border-white/20'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-bold text-white font-display">
                      <span className="font-mono text-[11px] text-amber-400 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="truncate">{templateLabelArabic(scene.template)}</span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-400">
                      {scene.captionSummary}
                    </p>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                    {formatTimecodeMs(scene.startMs)}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Selected Shot Inspector */}
        <div className="lg:col-span-7 rounded-xl border border-white/[0.08] bg-[#131A26] p-5">
          {selectedScene ? (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-white">
                  تخصيص اللقطة المحددة
                </h3>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {formatTimecodeMs(selectedScene.startMs)} – {formatTimecodeMs(selectedScene.endMs)}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-xs text-slate-300">
                  <span>قالب المشهد الكرتوني</span>
                  <select
                    value={selectedScene.template}
                    onChange={(e) =>
                      updateSelected({ template: e.target.value as SceneTemplate })
                    }
                    className="rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  >
                    {TEMPLATE_OPTIONS.map((tpl) => (
                      <option key={tpl} value={tpl}>
                        {templateLabelArabic(tpl)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 text-xs text-slate-300">
                  <span>حركة الكاميرا (GSAP/Motion)</span>
                  <select
                    value={selectedScene.cameraMotion}
                    onChange={(e) =>
                      updateSelected({ cameraMotion: e.target.value as CameraMotion })
                    }
                    className="rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  >
                    {CAMERA_OPTIONS.map((cam) => (
                      <option key={cam.value} value={cam.value}>
                        {cam.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 text-xs text-slate-300">
                  <span>المتحدث النشط</span>
                  <input
                    type="text"
                    value={selectedScene.speaker}
                    onChange={(e) => updateSelected({ speaker: e.target.value })}
                    className="rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </label>

                {selectedScene.template === 'bank_popup' ||
                selectedScene.template === 'split_phones' ? (
                  <label className="flex flex-col gap-1.5 text-xs text-slate-300">
                    <span>الرقم المميّز على الشاشة</span>
                    <input
                      type="text"
                      value={selectedScene.highlightAmount || ''}
                      placeholder="مثال: $1,000,000.00"
                      onChange={(e) =>
                        updateSelected({ highlightAmount: e.target.value })
                      }
                      className="rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 font-mono text-sm text-white placeholder:text-slate-600 focus:border-amber-500 focus:outline-none"
                    />
                  </label>
                ) : (
                  <label className="flex flex-col gap-1.5 text-xs text-slate-300">
                    <span>اسم الشركة / المبنى</span>
                    <input
                      type="text"
                      value={selectedScene.buildingName || ''}
                      placeholder="اتركه فارغاً أو أدخل اسماً"
                      onChange={(e) =>
                        updateSelected({ buildingName: e.target.value })
                      }
                      className="rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-amber-500 focus:outline-none"
                    />
                  </label>
                )}
              </div>

              <label className="flex flex-col gap-1.5 text-xs text-slate-300">
                <span>عنوان اللقطة / الشريط الداخلي</span>
                <input
                  type="text"
                  value={selectedScene.captionSummary}
                  onChange={(e) =>
                    updateSelected({ captionSummary: e.target.value })
                  }
                  className="rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                />
              </label>
            </div>
          ) : (
            <p className="text-sm text-slate-500">اختر مشهداً من القائمة لتعديله.</p>
          )}
        </div>
      </div>
    </div>
  );
}
