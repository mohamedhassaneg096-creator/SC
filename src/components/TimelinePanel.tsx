import type { MouseEvent } from 'react';
import type { AudioAssetInfo, ShotScene, WordTimestamp } from '../types/studio';
import { formatTimecodeMs, templateLabelArabic } from '../utils/studioLogic';

interface TimelinePanelProps {
  scenes: ShotScene[];
  words: WordTimestamp[];
  audio: AudioAssetInfo;
  currentTimeMs: number;
  selectedSceneId: string | null;
  onSeek: (ms: number) => void;
  onSelectScene: (id: string) => void;
}

const TEMPLATE_COLORS: Record<ShotScene['template'], string> = {
  bedroom_dialogue: 'bg-orange-500/25 border-orange-400/50 text-orange-100',
  whatsapp_scroll: 'bg-emerald-500/25 border-emerald-400/50 text-emerald-100',
  split_phones: 'bg-sky-500/25 border-sky-400/50 text-sky-100',
  bank_popup: 'bg-amber-500/25 border-amber-400/50 text-amber-100',
  office_exterior: 'bg-cyan-500/25 border-cyan-400/50 text-cyan-100',
  boss_car: 'bg-rose-500/25 border-rose-400/50 text-rose-100',
};

export function TimelinePanel({
  scenes,
  words,
  audio,
  currentTimeMs,
  selectedSceneId,
  onSeek,
  onSelectScene,
}: TimelinePanelProps) {
  const hasTimelineContent = scenes.length > 0 || words.length > 0 || audio.envelope.length > 0;
  const durationMs = hasTimelineContent ? Math.max(1000, audio.durationMs) : 0;
  const playheadPct =
    durationMs > 0 ? Math.min(100, Math.max(0, (currentTimeMs / durationMs) * 100)) : 0;

  const handleTrackClick = (e: MouseEvent<HTMLDivElement>) => {
    if (durationMs <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * durationMs);
  };

  const ticks =
    durationMs > 0
      ? Array.from({ length: 6 }, (_, idx) => (idx / 5) * durationMs)
      : [0, 0, 0, 0, 0, 0];

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#131A26] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h3 className="font-display text-sm font-bold text-slate-100">
            التايم لاين والمزامنة
          </h3>
          <span className="text-xs text-slate-500">·</span>
          <span className="text-xs text-slate-400 tabular-nums">
            {scenes.length} مشاهد · {words.length} كلمة موقّتة
          </span>
        </div>
        <span className="text-xs font-sans text-slate-400">
          {hasTimelineContent
            ? 'انقر على أي موضع أو مشهد للمعاينة الفورية'
            : 'فارغ — أضف نصاً أو ملفاً صوتياً لبدء المزامنة'}
        </span>
      </div>

      {/* Left-to-right NLE tracks container */}
      <div dir="ltr" className="relative select-none" onClick={handleTrackClick}>
        {/* Time ruler */}
        <div className="mb-1.5 flex justify-between px-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
          {ticks.map((ms, i) => (
            <span key={i}>{formatTimecodeMs(ms)}</span>
          ))}
        </div>

        {/* Track 1: Visual Scenes */}
        <div className="mb-2">
          <div className="mb-1 text-[11px] font-medium text-slate-400 text-right">
            المشاهد وحركة الكاميرا
          </div>
          <div className="relative flex h-12 w-full items-center justify-center overflow-hidden rounded-lg bg-[#0B0F17] border border-white/[0.06]">
            {scenes.length === 0 ? (
              <span className="text-[11px] text-slate-600" dir="rtl">
                لا توجد مشاهد مضافة بعد
              </span>
            ) : (
              scenes.map((scene) => {
                const leftPct = (scene.startMs / durationMs) * 100;
                const widthPct = Math.max(2, ((scene.endMs - scene.startMs) / durationMs) * 100);
                const isSelected = scene.id === selectedSceneId;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectScene(scene.id);
                      onSeek(scene.startMs + 80);
                    }}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`absolute top-1 bottom-1 flex items-center justify-center overflow-hidden rounded-md border px-2 text-xs font-semibold transition-all ${TEMPLATE_COLORS[scene.template]} ${
                      isSelected ? 'ring-2 ring-amber-400 brightness-125' : 'hover:brightness-110'
                    }`}
                  >
                    <span className="truncate font-display" dir="rtl">
                      {templateLabelArabic(scene.template)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Track 2: Sub-second word-level captions */}
        <div className="mb-2">
          <div className="mb-1 text-[11px] font-medium text-slate-400 text-right">
            توقيت الكلمات تحت الثانية
          </div>
          <div className="relative flex h-8 w-full items-center justify-center overflow-hidden rounded-lg bg-[#0B0F17] border border-white/[0.06]">
            {words.length === 0 ? (
              <span className="text-[11px] text-slate-600" dir="rtl">
                لا توجد كلمات موقّتة بعد
              </span>
            ) : (
              words.map((word) => {
                const leftPct = (word.startMs / durationMs) * 100;
                const widthPct = Math.max(0.8, ((word.endMs - word.startMs) / durationMs) * 100);
                const active = currentTimeMs >= word.startMs && currentTimeMs < word.endMs;
                return (
                  <button
                    key={word.id}
                    type="button"
                    title={`${word.word} (${formatTimecodeMs(word.startMs)} - ${formatTimecodeMs(word.endMs)})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSeek(word.startMs + 10);
                    }}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`absolute top-1 bottom-1 overflow-hidden rounded-sm border text-[10px] font-medium transition-colors ${
                      active
                        ? 'bg-amber-500 border-amber-300 text-slate-950 font-bold z-10'
                        : word.emphasis
                          ? 'bg-amber-500/20 border-amber-400/35 text-amber-200'
                          : 'bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {widthPct > 3.2 && <span className="px-0.5 truncate block" dir="rtl">{word.word}</span>}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Track 3: Audio Waveform */}
        <div>
          <div className="mb-1 text-[11px] font-medium text-slate-400 text-right">
            الموجة الصوتية والطاقة
          </div>
          <div className="flex h-10 w-full items-center justify-center gap-[2px] overflow-hidden rounded-lg bg-[#0B0F17] border border-white/[0.06] px-1">
            {audio.envelope.length === 0 ? (
              <span className="text-[11px] text-slate-600" dir="rtl">
                لم يُرفع ملف صوتي بعد
              </span>
            ) : (
              audio.envelope.map((val, idx) => {
                const pct = (idx / Math.max(1, audio.envelope.length)) * 100;
                const played = pct <= playheadPct;
                return (
                  <div
                    key={idx}
                    className={`flex-1 rounded-full transition-colors ${
                      played ? 'bg-teal-400' : 'bg-slate-600/60'
                    }`}
                    style={{ height: `${Math.max(14, val * 90)}%` }}
                  />
                );
              })
            )}
          </div>
        </div>

        {/* Vertical amber playhead (only when content exists) */}
        {durationMs > 0 && (
          <div
            className="pointer-events-none absolute top-4 bottom-0 z-20 w-[2px] bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.75)]"
            style={{ left: `${playheadPct}%` }}
          >
            <div className="absolute -top-1 -left-[5px] h-3 w-3 rounded-full bg-amber-400 ring-2 ring-slate-950" />
          </div>
        )}
      </div>
    </div>
  );
}
