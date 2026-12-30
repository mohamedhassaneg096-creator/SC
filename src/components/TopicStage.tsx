import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Lightbulb,
  Loader2,
  Wand2,
} from 'lucide-react';
import type {
  ReferenceProfile,
  ScriptBeat,
  TopicSuggestion,
} from '../types/studio';
import { templateLabelArabic } from '../utils/studioLogic';

interface TopicStageProps {
  topic: string;
  targetDurationSec: number;
  beats: ScriptBeat[];
  suggestions: TopicSuggestion[];
  activeReference: ReferenceProfile;
  providerMode: 'google_ai_studio' | 'freellm_router';
  routingPolicy: 'best_free_auto' | 'balanced_auto';
  freellmBaseUrl?: string;
  onTopicChange: (t: string) => void;
  onDurationChange: (sec: number) => void;
  onSuggestionsChange: (list: TopicSuggestion[]) => void;
  onScriptGenerated: (beats: ScriptBeat[], plainTranscript: string) => void;
  onNextStage: () => void;
}

const DURATION_OPTIONS = [10, 15, 30, 60, 90];

export function TopicStage({
  topic,
  targetDurationSec,
  beats,
  suggestions,
  activeReference,
  providerMode,
  routingPolicy,
  freellmBaseUrl = '',
  onTopicChange,
  onDurationChange,
  onSuggestionsChange,
  onScriptGenerated,
  onNextStage,
}: TopicStageProps) {
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [loadingScript, setLoadingScript] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastModelUsed, setLastModelUsed] = useState<string | null>(null);

  const handleSuggestTopics = async () => {
    setErrorMsg(null);
    setLoadingSuggestions(true);
    try {
      const res = await fetch('/api/suggest-topics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceStyle: activeReference.writingStyleRules,
          targetDurationSec,
          providerMode,
          routingPolicy,
          baseUrl: freellmBaseUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر جلب اقتراحات المواضيع');
      if (Array.isArray(data.topics) && data.topics.length > 0) {
        onSuggestionsChange(data.topics);
        setLastModelUsed(data.modelUsed || null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء الاتصال بالخادم');
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const handleGenerateScript = async () => {
    setErrorMsg(null);
    if (topic.trim().length < 3) {
      setErrorMsg('اكتب موضوع الفيديو أولاً أو اختر من الاقتراحات بالأسفل.');
      return;
    }
    setLoadingScript(true);
    try {
      const res = await fetch('/api/generate-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          targetDurationSec,
          referenceStyle: activeReference.writingStyleRules,
          dialect: activeReference.dialect,
          narratorName: activeReference.narratorName,
          providerMode,
          routingPolicy,
          baseUrl: freellmBaseUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر توليد النص');
      if (Array.isArray(data.beats) && data.beats.length > 0) {
        const plain =
          data.plainTranscript?.trim() ||
          data.beats.map((b: ScriptBeat) => `${b.speaker}: ${b.text}`).join('\n');
        onScriptGenerated(data.beats, plain);
        setLastModelUsed(data.modelUsed || null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء توليد النص');
    } finally {
      setLoadingScript(false);
    }
  };

  const plainTextForCopy = beats.map((b) => `${b.speaker}: ${b.text}`).join('\n');

  const handleCopyScript = async () => {
    if (!plainTextForCopy.trim()) return;
    try {
      await navigator.clipboard.writeText(plainTextForCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg('تعذر النسخ التلقائي — يمكنك تحديد النص ونسخه يدوياً.');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header row */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-bold text-white">
            01. اختيار الموضوع وتوليد النص
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            يكتب المحرك النص تلقائياً بنفس إيقاع وأسلوب «{activeReference.name}».
          </p>
        </div>
        {lastModelUsed && (
          <span className="text-xs text-slate-400 font-mono">
            المختار تلقائياً: {lastModelUsed}
          </span>
        )}
      </div>

      {/* Topic input & duration */}
      <div className="flex flex-col gap-4 rounded-xl border border-white/[0.08] bg-[#131A26] p-5">
        <div className="flex flex-col gap-2">
          <label
            htmlFor="topic-input"
            className="text-sm font-semibold text-slate-200"
          >
            فكرة أو موضوع الفيديو
          </label>
          <textarea
            id="topic-input"
            rows={2}
            value={topic}
            onChange={(e) => onTopicChange(e.target.value)}
            placeholder="مثال: لو نزل مليون دولار في حساب كل موظف بنفس اللحظة..."
            className="w-full resize-none rounded-lg border border-white/10 bg-[#0B0F17] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Duration selector */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-400">المدة المطلوبة:</span>
            <div className="flex items-center gap-1 rounded-lg bg-[#0B0F17] p-1 border border-white/[0.06]">
              {DURATION_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onDurationChange(sec)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                    targetDurationSec === sec
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {sec} ث
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSuggestTopics}
              disabled={loadingSuggestions}
              className="flex h-10 items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {loadingSuggestions ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
              )}
              <span>اقترح مواضيع</span>
            </button>

            <button
              type="button"
              onClick={handleGenerateScript}
              disabled={loadingScript}
              className="flex h-10 items-center gap-2 rounded-lg bg-amber-500 px-5 font-display text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {loadingScript ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="h-4 w-4" />
              )}
              <span>توليد النص</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <p className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">
            {errorMsg}
          </p>
        )}
      </div>

      {/* Topic suggestions */}
      {suggestions.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <h3 className="text-xs font-semibold text-slate-400">
            مواضيع مقترحة على أسلوب المرجع (انقر لاختيار أي موضوع)
          </h3>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {suggestions.map((item, idx) => (
              <button
                key={`${item.title}-${idx}`}
                type="button"
                onClick={() => {
                  onTopicChange(item.title);
                  if (item.estimatedSec) onDurationChange(item.estimatedSec);
                }}
                className={`flex flex-col items-start gap-1 rounded-lg border px-4 py-3 text-right transition-colors ${
                  topic === item.title
                    ? 'border-amber-500/60 bg-amber-500/10'
                    : 'border-white/[0.07] bg-[#131A26] hover:border-white/20'
                }`}
              >
                <span className="font-display text-sm font-bold text-white">
                  {item.title}
                </span>
                <span className="text-xs text-slate-400 leading-relaxed">
                  {item.hook}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Generated Script Beats */}
      <div className="rounded-xl border border-white/[0.08] bg-[#131A26] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-white">
              السيناريو الجاهز للتعليق الصوتي
            </h3>
            <p className="text-xs text-slate-400 tabular-nums">
              {beats.length} مشاهد · انسخ النص لتحويله إلى صوت في أي أداة خارجية ثم ارفعه في الخطوة التالية
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyScript}
              className="flex h-9 items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 text-xs font-semibold text-slate-100 transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>تم نسخ النص</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>نسخ النص</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onNextStage}
              className="flex h-9 items-center gap-1.5 rounded-lg bg-teal-500/15 border border-teal-400/40 px-4 text-xs font-semibold text-teal-200 transition-colors hover:bg-teal-500/25 whitespace-nowrap shrink-0"
            >
              <span>الانتقال للصوت</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {beats.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            لم يتم توليد نص بعد. اكتب الموضوع ثم اضغط «توليد النص».
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {beats.map((beat, idx) => (
              <div key={beat.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="flex-1">
                  <div className="mb-1 flex items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono text-slate-500 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="font-semibold text-amber-400">
                      {beat.speaker}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{templateLabelArabic(beat.suggestedTemplate)}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-100 leading-relaxed">
                    {beat.text}
                  </p>
                  {beat.visualHint && (
                    <p className="mt-1 text-xs text-slate-500">
                      لقطة مقترحة: {beat.visualHint}
                    </p>
                  )}
                </div>
                <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0 pt-1">
                  ~{beat.durationHintSec.toFixed(1)} ث
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
