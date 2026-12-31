import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  CircleDashed,
  Copy,
  Download,
  Film,
  Loader2,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DetailedToolProbe,
  ProviderStatus,
  ProviderTestResult,
  ReferenceProfile,
  ToolCheckState,
} from '../types/studio';
import { getAutoFallbackModels } from '../utils/studioLogic';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  references: ReferenceProfile[];
  activeReferenceId: string;
  providerMode: 'google_ai_studio' | 'freellm_router';
  routingPolicy: 'best_free_auto' | 'balanced_auto';
  freellmBaseUrl: string;
  providerStatus: ProviderStatus | null;
  providerTestResults: Partial<Record<'google_ai_studio' | 'freellm_router', ProviderTestResult>>;
  testingProvider: 'google_ai_studio' | 'freellm_router' | null;
  detailedToolProbes: DetailedToolProbe[];
  toolsProbedAt: string | null;
  probingTools: boolean;
  onSelectReference: (id: string) => void;
  onUpdateReference: (ref: ReferenceProfile) => void;
  onAddReference: (ref: ReferenceProfile) => void;
  onDeleteReference: (id: string) => void;
  onProviderModeChange: (mode: 'google_ai_studio' | 'freellm_router') => void;
  onRoutingPolicyChange: (policy: 'best_free_auto' | 'balanced_auto') => void;
  onFreellmBaseUrlChange: (url: string) => void;
  onTestProvider: (mode: 'google_ai_studio' | 'freellm_router') => Promise<void>;
  onRunFullToolProbe: () => Promise<void>;
  onRefreshHealth?: () => Promise<ProviderStatus | null>;
}

const TOOL_CATEGORY_LABELS: Record<DetailedToolProbe['category'], string> = {
  browser: 'قدرات المتصفح المباشرة',
  system: 'أساسيات الجهاز',
  engine: 'محركات الفيديو والتركيب',
  motion: 'الحركة والرسوم الكرتونية',
  audio: 'الصوت والمحاذاة',
  export: 'التصدير والاستيراد',
};

function renderStateMeta(state: ToolCheckState) {
  switch (state) {
    case 'connected':
      return {
        label: 'متصل وجاهز',
        badgeClass: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
        cardClass: 'border-emerald-500/30 bg-emerald-500/[0.04]',
        dotClass: 'bg-emerald-500',
        icon: <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />,
      };
    case 'link_error':
      return {
        label: 'مشكلة في الربط',
        badgeClass: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
        cardClass: 'border-amber-500/30 bg-amber-500/[0.04]',
        dotClass: 'bg-amber-500',
        icon: <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />,
      };
    case 'missing':
      return {
        label: 'غير موجود',
        badgeClass: 'border-rose-500/35 bg-rose-500/10 text-rose-300',
        cardClass: 'border-rose-500/30 bg-rose-500/[0.04]',
        dotClass: 'bg-rose-500',
        icon: <XCircle className="h-4 w-4 text-rose-400 shrink-0" />,
      };
    default:
      return {
        label: 'لم يُفحص بعد',
        badgeClass: 'border-white/10 bg-white/[0.03] text-slate-400',
        cardClass: 'border-white/[0.07] bg-[#131A26]',
        dotClass: 'bg-slate-600',
        icon: <CircleDashed className="h-4 w-4 text-slate-500 shrink-0" />,
      };
  }
}

export function SettingsModal({
  open,
  onClose,
  references,
  activeReferenceId,
  providerMode,
  routingPolicy,
  freellmBaseUrl,
  providerStatus,
  providerTestResults,
  testingProvider,
  detailedToolProbes,
  toolsProbedAt,
  probingTools,
  onSelectReference,
  onUpdateReference,
  onAddReference,
  onDeleteReference,
  onProviderModeChange,
  onRoutingPolicyChange,
  onFreellmBaseUrlChange,
  onTestProvider,
  onRunFullToolProbe,
  onRefreshHealth,
}: SettingsModalProps) {
  const [tab, setTab] = useState<'references' | 'api' | 'tools'>('references');
  const [copiedEnv, setCopiedEnv] = useState(false);
  const [refreshingKeyStatus, setRefreshingKeyStatus] = useState(false);
  const activeRef =
    references.find((r) => r.id === activeReferenceId) || references[0];
  const fallbackChain = getAutoFallbackModels(providerMode, routingPolicy);
  const activeTestResult = providerTestResults[providerMode];
  const activeStateMeta = renderStateMeta(activeTestResult?.state ?? 'untested');

  if (!open) return null;

  const activeEnvVarName =
    providerMode === 'freellm_router' ? 'FREELLM_API_KEY' : 'GEMINI_API_KEY';
  const activeKeyConfigured =
    providerMode === 'freellm_router'
      ? Boolean(providerStatus?.freellmKeyConfigured)
      : Boolean(providerStatus?.geminiKeyConfigured);
  const envTemplate =
    providerMode === 'freellm_router'
      ? `FREELLM_API_KEY=\nFREELLM_BASE_URL=${freellmBaseUrl.trim() || 'https://openrouter.ai/api/v1'}`
      : 'GEMINI_API_KEY=';

  const handleCopyEnvTemplate = async () => {
    try {
      await navigator.clipboard.writeText(envTemplate);
      setCopiedEnv(true);
      setTimeout(() => setCopiedEnv(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  const handleDownloadEnvTemplate = () => {
    const content = `# ضع مفتاحك هنا بعد علامة = ثم احفظ الملف باسم .env داخل مجلد الأداة (بجانب package.json)\n${envTemplate}\n`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '.env';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRefreshKeyStatus = async () => {
    if (!onRefreshHealth || refreshingKeyStatus) return;
    setRefreshingKeyStatus(true);
    try {
      await onRefreshHealth();
    } finally {
      setRefreshingKeyStatus(false);
    }
  };

  const connectedCount = detailedToolProbes.filter((t) => t.state === 'connected').length;
  const linkErrorCount = detailedToolProbes.filter((t) => t.state === 'link_error').length;
  const missingCount = detailedToolProbes.filter((t) => t.state === 'missing').length;
  const untestedCount = detailedToolProbes.filter((t) => t.state === 'untested').length;

  const probeCategories: DetailedToolProbe['category'][] = [
    'browser',
    'system',
    'engine',
    'motion',
    'audio',
    'export',
  ];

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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-lg font-bold text-white">
              الإعدادات
            </h2>
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#0B0F17] p-1">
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
                الربط الذكي واختبار API
              </button>
              <button
                type="button"
                onClick={() => setTab('tools')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'tools'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                الأدوات وفحص الجهاز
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
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {tab === 'references' && (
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
                        <span className="font-mono text-xs text-slate-300" dir="ltr">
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
                            <span className="font-mono font-normal text-slate-400 tabular-nums" dir="ltr">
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
          )}

          {tab === 'api' && (
            <div className="flex flex-col gap-5">
              {/* Clear secure key setup card (no raw API key inputs in browser UI) */}
              <div className="rounded-xl border border-teal-500/25 bg-[#0B0F17] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 shrink-0 text-teal-400" />
                    <h3 className="font-display text-sm font-bold text-white">
                      أين أضع مفتاح الـ API بأمان؟
                    </h3>
                  </div>
                  <span className="rounded-md border border-white/10 bg-[#131A26] px-2.5 py-1 text-[11px] font-semibold text-slate-300">
                    <bdi>{activeEnvVarName}</bdi>:{' '}
                    <span className={activeKeyConfigured ? 'text-emerald-300' : 'text-amber-300'}>
                      {activeKeyConfigured ? 'مُضاف على الخادم' : 'غير مُضاف بعد'}
                    </span>
                  </span>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">
                  لا توجد خانة لكتابة مفتاح الـ API داخل الصفحة لحمايته من التسريب (بخلاف <span className="font-mono text-slate-200" dir="ltr">OpenAI Base URL</span> لأنه مجرد رابط عام وليس مفتاحاً سرياً). يُضاف المفتاح خارج الصفحة على الخادم فقط:
                </p>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-white/[0.07] bg-[#131A26] p-3 space-y-1.5">
                    <div className="font-bold text-white">1. هنا في AI Studio</div>
                    <p className="text-slate-400 leading-relaxed">
                      من <span className="text-slate-200 font-semibold">لوحة AI Studio الخارجية</span> (وليس زر الإعدادات داخل التطبيق)، افتح{' '}
                      <span dir="ltr" className="inline-block whitespace-nowrap font-semibold text-slate-200">Settings → Secrets</span> وأضف{' '}
                      <span className="font-mono text-amber-300" dir="ltr">{activeEnvVarName}</span> وألصق المفتاح داخله.
                    </p>
                  </div>

                  <div className="rounded-lg border border-white/[0.07] bg-[#131A26] p-3 space-y-1.5">
                    <div className="font-bold text-white">2. على جهازك (ويندوز)</div>
                    <p className="text-slate-400 leading-relaxed">
                      اضغط «تحميل قالب .env» وضعه داخل مجلد الأداة بجانب <span className="font-mono text-slate-200" dir="ltr">package.json</span> (باسم <span className="font-mono text-slate-200" dir="ltr">.env</span> فقط وليس <span className="font-mono text-slate-200" dir="ltr">.env.txt</span>)، وألصق المفتاح بعد <span className="font-mono text-white" dir="ltr">=</span> ثم أعد تشغيل الأداة.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <code
                    dir="ltr"
                    className="rounded-md border border-white/[0.08] bg-[#131A26] px-3 py-1.5 font-mono text-[11px] text-slate-200 whitespace-pre-wrap"
                  >
                    {envTemplate}
                  </code>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleDownloadEnvTemplate}
                      className="flex h-8 items-center gap-1.5 rounded-md border border-teal-500/35 bg-teal-500/10 px-3 text-xs font-semibold text-teal-200 hover:bg-teal-500/20 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>تحميل قالب .env</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyEnvTemplate}
                      className="flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10 whitespace-nowrap"
                    >
                      {copiedEnv ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedEnv ? 'تم النسخ' : 'نسخ القالب'}</span>
                    </button>
                    {onRefreshHealth && (
                      <button
                        type="button"
                        onClick={handleRefreshKeyStatus}
                        disabled={refreshingKeyStatus}
                        className="flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-60 whitespace-nowrap"
                      >
                        {refreshingKeyStatus ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        <span>تحديث الحالة</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Provider choice */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0B0F17] p-5">
                <h3 className="font-display text-base font-bold text-white">
                  اختيار المزوّد والتبديل التلقائي بين النماذج المجانية
                </h3>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  لا تختار النموذج يدوياً: تبدأ الأداة بأقوى نموذج مجاني متاح، وإذا لم يستجب أو وصل للحد، تنتقل تلقائياً للنموذج الأخف.
                </p>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => onProviderModeChange('google_ai_studio')}
                    className={`flex flex-col items-start gap-1.5 rounded-xl border p-4 text-right transition-colors ${
                      providerMode === 'google_ai_studio'
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-white/10 bg-[#131A26] hover:border-white/25'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        Google AI Studio
                      </span>
                      <span className="font-mono text-[10px] text-slate-400" dir="ltr">
                        {providerStatus?.geminiKeyConfigured ? 'مفتاح موجود' : 'بدون مفتاح'}
                      </span>
                    </div>
                    <span className="text-xs text-slate-400 leading-relaxed">
                      يختار أقوى نموذج مجاني أولاً ثم ينتقل تلقائياً للأخف عند الحاجة.
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onProviderModeChange('freellm_router')}
                    className={`flex flex-col items-start gap-1.5 rounded-xl border p-4 text-right transition-colors ${
                      providerMode === 'freellm_router'
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-white/10 bg-[#131A26] hover:border-white/25'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        FreeLLM (متوافق مع OpenAI)
                      </span>
                      <span className="font-mono text-[10px] text-slate-400" dir="ltr">
                        {providerStatus?.freellmKeyConfigured ? 'مفتاح موجود' : 'بدون مفتاح'}
                      </span>
                    </div>
                    <span className="text-xs text-slate-400 leading-relaxed">
                      يربط بأي مزوّد متوافق مع OpenAI عبر رابط Base URL أدناه.
                    </span>
                  </button>
                </div>

                {/* OpenAI Base URL input for FreeLLM */}
                {providerMode === 'freellm_router' && (
                  <div className="mt-4 flex flex-col gap-1.5">
                    <label
                      htmlFor="freellm-base-url"
                      className="text-xs font-semibold text-slate-300"
                    >
                      رابط OpenAI Base URL
                    </label>
                    <input
                      id="freellm-base-url"
                      type="url"
                      dir="ltr"
                      value={freellmBaseUrl}
                      onChange={(e) => onFreellmBaseUrlChange(e.target.value)}
                      placeholder="https://openrouter.ai/api/v1"
                      className="rounded-lg border border-white/15 bg-[#131A26] px-3.5 py-2.5 font-mono text-xs text-white placeholder:text-slate-600 focus:border-amber-500 focus:outline-none"
                    />
                    <span className="text-[11px] text-slate-500">
                      مثال عام: <span className="font-mono" dir="ltr">https://openrouter.ai/api/v1</span> — هذا رابط عام وليس مفتاحاً سرياً؛ مفتاح <span className="font-mono" dir="ltr">FREELLM_API_KEY</span> يُضاف في <span className="font-mono" dir="ltr">Secrets</span> أو ملف <span className="font-mono" dir="ltr">.env</span> أعلاه.
                    </span>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-400">سياسة الاختيار التلقائي:</span>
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
                        الأقوى مجاناً أولاً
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
                        الأسرع ثم الأقوى
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid="test-provider-btn"
                    onClick={() => onTestProvider(providerMode)}
                    disabled={testingProvider === providerMode}
                    className="flex h-10 items-center gap-2 rounded-lg bg-amber-500 px-5 font-display text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {testingProvider === providerMode ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Activity className="h-4 w-4" />
                    )}
                    <span>اختبار الاتصال الذكي</span>
                  </button>
                </div>
              </div>

              {/* Honest Live Test Result Card */}
              <div
                data-testid="provider-test-status"
                className={`rounded-xl border p-5 transition-colors ${activeStateMeta.cardClass}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
                  <div className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${activeStateMeta.dotClass}`} />
                    <span className="text-xs font-bold text-white">
                      نتيجة الاختبار الفعلي
                    </span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${activeStateMeta.badgeClass}`}
                  >
                    {activeStateMeta.icon}
                    <span>{activeTestResult ? activeStateMeta.label : 'لم يُختبَر بعد'}</span>
                  </span>
                </div>

                {!activeTestResult ? (
                  <p className="mt-3 text-xs text-slate-400 leading-relaxed">
                    لم يتم تشغيل اختبار الاتصال بعد. اضغط «اختبار الاتصال الذكي» للتحقق فعلياً من صلاحية المفتاح واستجابة النماذج المجانية.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2 text-xs">
                    <p className="text-slate-100 leading-relaxed">
                      {activeTestResult.messageArabic}
                    </p>
                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
                      {activeTestResult.verifiedModel && (
                        <span>
                          النموذج المُتحقَّق:{' '}
                          <span className="font-mono text-slate-200" dir="ltr">
                            {activeTestResult.verifiedModel}
                          </span>
                        </span>
                      )}
                      {typeof activeTestResult.availableModelsCount === 'number' && (
                        <span className="tabular-nums">
                          النماذج المتاحة: {activeTestResult.availableModelsCount}
                        </span>
                      )}
                      {typeof activeTestResult.latencyMs === 'number' && (
                        <span className="font-mono tabular-nums" dir="ltr">
                          {activeTestResult.latencyMs}ms
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <div className="mt-4 pt-3 border-t border-white/[0.06]">
                  <span className="text-[11px] text-slate-500">
                    تسلسل التبديل التلقائي (من الأقوى مجاناً إلى الأخف):
                  </span>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2" dir="ltr">
                    {fallbackChain.map((model, idx) => (
                      <span
                        key={model}
                        className="rounded-md border border-white/[0.08] bg-[#0B0F17] px-2.5 py-1 font-mono text-[11px] text-slate-300"
                      >
                        {idx + 1}. {model}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'tools' && (
            <div className="flex flex-col gap-5">
              {/* Scan Header */}
              <div className="flex flex-col gap-4 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between rounded-xl border border-white/[0.08] bg-[#0B0F17] p-5">
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-base font-bold text-white">
                    الفحص الشامل لأدوات الجهاز والربط
                  </h3>
                  <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                    لا توجد أي إضاءة افتراضية قبل الفحص. عند الضغط يتم فحص كل أداة فعلياً: أخضر (موجودة ومربوطة)، برتقالي (مشكلة ربط أو اعتماد)، أحمر (غير موجودة).
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="run-full-device-probe-btn"
                  onClick={onRunFullToolProbe}
                  disabled={probingTools}
                  className="flex h-10 items-center gap-2 rounded-lg bg-amber-500 px-5 font-display text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {probingTools ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Activity className="h-4 w-4" />
                  )}
                  <span>فحص شامل للجهاز والربط</span>
                </button>
              </div>

              {/* Honest Summary Counts */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
                <div className="rounded-lg border border-white/[0.07] bg-[#0B0F17] px-3.5 py-3">
                  <span className="text-slate-400">متصلة ومربوطة</span>
                  <div className="mt-1 font-display text-xl font-bold text-emerald-400 tabular-nums">
                    {connectedCount}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-[#0B0F17] px-3.5 py-3">
                  <span className="text-slate-400">مشكلة في الربط</span>
                  <div className="mt-1 font-display text-xl font-bold text-amber-400 tabular-nums">
                    {linkErrorCount}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-[#0B0F17] px-3.5 py-3">
                  <span className="text-slate-400">غير موجودة</span>
                  <div className="mt-1 font-display text-xl font-bold text-rose-400 tabular-nums">
                    {missingCount}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-[#0B0F17] px-3.5 py-3">
                  <span className="text-slate-400">لم تُفحص بعد</span>
                  <div className="mt-1 font-display text-xl font-bold text-slate-400 tabular-nums">
                    {untestedCount}
                  </div>
                </div>
              </div>

              {toolsProbedAt && (
                <p className="text-[11px] text-slate-500">
                  آخر فحص فعلي: <span className="font-mono" dir="ltr">{new Date(toolsProbedAt).toLocaleTimeString('ar-EG')}</span>
                </p>
              )}

              {/* Categorized Tool Probes */}
              <div className="space-y-5">
                {probeCategories.map((cat) => {
                  const items = detailedToolProbes.filter((t) => t.category === cat);
                  if (items.length === 0) return null;
                  return (
                    <div key={cat}>
                      <h4 className="mb-2.5 text-xs font-bold text-slate-400">
                        {TOOL_CATEGORY_LABELS[cat]}
                      </h4>
                      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                        {items.map((tool) => {
                          const meta = renderStateMeta(tool.state);
                          return (
                            <div
                              key={tool.id}
                              data-tool-id={tool.id}
                              data-tool-state={tool.state}
                              className={`flex flex-col gap-1.5 rounded-lg border p-3.5 text-xs transition-colors ${meta.cardClass}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className={`h-2 w-2 rounded-full shrink-0 ${meta.dotClass}`} />
                                  <span className="font-mono font-bold text-white truncate" dir="ltr">
                                    {tool.name}
                                  </span>
                                </div>
                                <span
                                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap shrink-0 ${meta.badgeClass}`}
                                >
                                  {meta.label}
                                </span>
                              </div>

                              <p className="text-[11px] text-slate-300 leading-relaxed">
                                {tool.detailArabic}
                              </p>

                              {tool.version && tool.state === 'connected' && (
                                <p className="font-mono text-[10px] text-slate-500 truncate" dir="ltr" title={tool.version}>
                                  {tool.version}
                                </p>
                              )}

                              {tool.state !== 'connected' && tool.state !== 'untested' && tool.installHint && (
                                <p className="font-mono text-[10px] text-slate-400 truncate" dir="ltr" title={tool.installHint}>
                                  {tool.installHint}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
