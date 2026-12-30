import { useState } from 'react';
import { Check, Film, Plus, Trash2, X } from 'lucide-react';
import type { ProviderStatus, ReferenceProfile } from '../types/studio';
import { selectAutoModel } from '../utils/studioLogic';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  references: ReferenceProfile[];
  activeReferenceId: string;
  providerMode: 'google_ai_studio' | 'freellm_router';
  routingPolicy: 'best_free_auto' | 'balanced_auto';
  providerStatus: ProviderStatus | null;
  onSelectReference: (id: string) => void;
  onUpdateReference: (ref: ReferenceProfile) => void;
  onAddReference: (ref: ReferenceProfile) => void;
  onDeleteReference: (id: string) => void;
  onProviderModeChange: (mode: 'google_ai_studio' | 'freellm_router') => void;
  onRoutingPolicyChange: (policy: 'best_free_auto' | 'balanced_auto') => void;
}

export function SettingsModal({
  open,
  onClose,
  references,
  activeReferenceId,
  providerMode,
  routingPolicy,
  providerStatus,
  onSelectReference,
  onUpdateReference,
  onAddReference,
  onDeleteReference,
  onProviderModeChange,
  onRoutingPolicyChange,
}: SettingsModalProps) {
  const [tab, setTab] = useState<'references' | 'api'>('references');
  const activeRef =
    references.find((r) => r.id === activeReferenceId) || references[0];
  const autoInfo = selectAutoModel(providerMode, routingPolicy);

  if (!open) return null;

  const handleCreateCustomRef = () => {
    const newRef: ReferenceProfile = {
      id: `ref-${Date.now()}`,
      name: `مرجع مخصص ${references.length + 1}`,
      brandMark: 'ق',
      narratorName: 'الراوي',
      accentColor: '#14b8a6',
      hudAccentColor: '#f59e0b',
      dayBadgeText: 'الحلقة الأولى',
      startClockLabel: '10:00 ص',
      dialect: 'عربية بيضاء سريعة',
      pacingSecPerShot: 2.0,
      outlineWidth: 3,
      writingStyleRules:
        'اكتب قصة سريعة بمدخل صادم ومشاهد بصرية متلاحقة كل ثانيتين مع إبراز كلمة مفتاحية في كل جملة.',
      sampleVideos: [],
      isDefault: false,
    };
    onAddReference(newRef);
    onSelectReference(newRef.id);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="الإعدادات والمرجع البصري"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#131A26] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-lg font-bold text-white">
              الإعدادات والمرجع البصري
            </h2>
            <div className="flex items-center gap-1 rounded-lg bg-[#0B0F17] p-1">
              <button
                type="button"
                onClick={() => setTab('references')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'references'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                المراجع وأسلوب الكتابة
              </button>
              <button
                type="button"
                onClick={() => setTab('api')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'api'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                الربط الذكي التلقائي
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الإعدادات"
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'references' ? (
            <div className="flex flex-col gap-6">
              {/* Profile Selector */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {references.map((ref) => {
                    const selected = ref.id === activeReferenceId;
                    return (
                      <button
                        key={ref.id}
                        type="button"
                        onClick={() => onSelectReference(ref.id)}
                        className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          selected
                            ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                            : 'border-white/10 bg-[#0B0F17] text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {selected && <Check className="h-3.5 w-3.5" />}
                        <span>{ref.name}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={handleCreateCustomRef}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white hover:bg-white/10 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>مرجع جديد</span>
                </button>
              </div>

              {/* Active Reference Editor */}
              {activeRef && (
                <div className="flex flex-col gap-4 rounded-xl border border-white/[0.08] bg-[#0B0F17] p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-white">
                      تعديل هوية وأسلوب المرجع النشط
                    </h3>
                    {!activeRef.isDefault && references.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteReference(activeRef.id)}
                        className="flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>حذف المرجع</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="flex flex-col gap-1 text-xs text-slate-400">
                      <span>اسم المرجع</span>
                      <input
                        type="text"
                        value={activeRef.name}
                        onChange={(e) =>
                          onUpdateReference({ ...activeRef, name: e.target.value })
                        }
                        className="rounded-lg border border-white/10 bg-[#131A26] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-slate-400">
                      <span>اسم الراوي</span>
                      <input
                        type="text"
                        value={activeRef.narratorName}
                        onChange={(e) =>
                          onUpdateReference({
                            ...activeRef,
                            narratorName: e.target.value,
                          })
                        }
                        className="rounded-lg border border-white/10 bg-[#131A26] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-slate-400">
                      <span>شعار الزاوية (مثل: لو)</span>
                      <input
                        type="text"
                        maxLength={4}
                        value={activeRef.brandMark}
                        onChange={(e) =>
                          onUpdateReference({
                            ...activeRef,
                            brandMark: e.target.value,
                          })
                        }
                        className="rounded-lg border border-white/10 bg-[#131A26] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="flex flex-col gap-1 text-xs text-slate-400">
                      <span>اللهجة / الأسلوب اللغوي</span>
                      <input
                        type="text"
                        value={activeRef.dialect}
                        onChange={(e) =>
                          onUpdateReference({ ...activeRef, dialect: e.target.value })
                        }
                        className="rounded-lg border border-white/10 bg-[#131A26] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-slate-400">
                      <span>عنوان اليوم / الحلقة</span>
                      <input
                        type="text"
                        value={activeRef.dayBadgeText}
                        onChange={(e) =>
                          onUpdateReference({
                            ...activeRef,
                            dayBadgeText: e.target.value,
                          })
                        }
                        className="rounded-lg border border-white/10 bg-[#131A26] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-slate-400">
                      <span>اللون الرئيسي للكابشن والتمييز</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={activeRef.accentColor}
                          onChange={(e) =>
                            onUpdateReference({
                              ...activeRef,
                              accentColor: e.target.value,
                            })
                          }
                          className="h-9 w-12 cursor-pointer rounded border border-white/15 bg-transparent"
                        />
                        <span className="font-mono text-xs text-slate-300">
                          {activeRef.accentColor}
                        </span>
                      </div>
                    </label>
                  </div>

                  <label className="flex flex-col gap-1.5 text-xs text-slate-400">
                    <span>قواعد أسلوب الكتابة (تُرسل تلقائياً لمولّد النصوص والمشاهد)</span>
                    <textarea
                      rows={5}
                      value={activeRef.writingStyleRules}
                      onChange={(e) =>
                        onUpdateReference({
                          ...activeRef,
                          writingStyleRules: e.target.value,
                        })
                      }
                      className="rounded-lg border border-white/10 bg-[#131A26] px-3 py-2.5 text-sm leading-relaxed text-slate-100 focus:border-amber-500 focus:outline-none"
                    />
                  </label>
                </div>
              )}

              {/* Embedded real reference videos analysis */}
              {activeRef && activeRef.sampleVideos.length > 0 && (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Film className="h-4 w-4 text-amber-400" />
                    <h3 className="font-display text-sm font-bold text-white">
                      مقاطع المرجع البصري المحلّلة (10 ثوانٍ · 30fps)
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {activeRef.sampleVideos.map((vid) => (
                      <div
                        key={vid.id}
                        className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0F17]"
                      >
                        <video
                          src={vid.src}
                          controls
                          playsInline
                          preload="metadata"
                          className="aspect-video w-full bg-black object-contain"
                        />
                        <div className="p-3.5">
                          <div className="flex items-center justify-between text-xs font-bold text-white font-display">
                            <span>{vid.label}</span>
                            <span className="font-mono font-normal text-slate-400 tabular-nums">
                              {vid.resolution} · {vid.fps}fps
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                            {vid.notes}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="rounded-xl border border-white/[0.08] bg-[#0B0F17] p-5">
                <h3 className="font-display text-base font-bold text-white">
                  توجيه النماذج التلقائي (الأقوى والأوفر مجاناً)
                </h3>
                <p className="mt-1 text-sm text-slate-400 leading-relaxed">
                  لا يحتاج المستخدم لاختيار اسم النموذج يدوياً. تقوم الأداة تلقائياً باختيار أقوى وأوفر نموذج متاح من المزوّد المتصل عبر الخادم حسب نوع المهمة (كتابة، تفريغ صوتي، توليد صوت، أو إخراج مشاهد).
                </p>

                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => onProviderModeChange('google_ai_studio')}
                    className={`flex flex-col items-start gap-1 rounded-xl border p-4 text-right transition-colors ${
                      providerMode === 'google_ai_studio'
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-white/10 bg-[#131A26] hover:border-white/25'
                    }`}
                  >
                    <span className="font-display text-sm font-bold text-white">
                      Google AI Studio (موصى به)
                    </span>
                    <span className="text-xs text-slate-400">
                      مربوط تلقائياً عبر خادم التطبيق وإعدادات Secrets
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onProviderModeChange('freellm_router')}
                    className={`flex flex-col items-start gap-1 rounded-xl border p-4 text-right transition-colors ${
                      providerMode === 'freellm_router'
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-white/10 bg-[#131A26] hover:border-white/25'
                    }`}
                  >
                    <span className="font-display text-sm font-bold text-white">
                      وضع التوجيه الاقتصادي (FreeLLM)
                    </span>
                    <span className="text-xs text-slate-400">
                      أولوية النماذج المجانية والأسرع لتقليل استهلاك الحصة
                    </span>
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <span className="text-xs text-slate-400">سياسة الاختيار:</span>
                  <div className="flex items-center gap-1 rounded-lg bg-[#131A26] p-1 border border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => onRoutingPolicyChange('best_free_auto')}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        routingPolicy === 'best_free_auto'
                          ? 'bg-teal-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      الأقوى والأوفر تلقائياً
                    </button>
                    <button
                      type="button"
                      onClick={() => onRoutingPolicyChange('balanced_auto')}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        routingPolicy === 'balanced_auto'
                          ? 'bg-teal-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      الأسرع والمتوازن
                    </button>
                  </div>
                </div>
              </div>

              {/* Live auto-routing readout */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0B0F17] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
                  <span className="text-xs font-semibold text-slate-300">
                    حالة الاتصال بالخادم
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      providerStatus?.aiReady ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {providerStatus?.aiReady
                      ? 'متصل وجاهز للتوليد الذكي'
                      : 'تحقق من تفعيل المفتاح في Settings > Secrets'}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                  <div className="flex flex-col gap-1">
                    <span className="text-slate-500">كتابة النص وإخراج المشاهد</span>
                    <span className="font-mono font-semibold text-slate-100">
                      {autoInfo.textModel}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-slate-500">التفريغ الصوتي الدقيق</span>
                    <span className="font-mono font-semibold text-slate-100">
                      {autoInfo.transcribeModel}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-slate-500">توليد التعليق الصوتي</span>
                    <span className="font-mono font-semibold text-slate-100">
                      {autoInfo.ttsModel}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
