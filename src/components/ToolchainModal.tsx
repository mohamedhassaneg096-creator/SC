import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Download,
  Loader2,
  MonitorDown,
  Play,
  Terminal,
  X,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import type {
  DetailedToolProbe,
  ProjectState,
  ToolchainItem,
  ToolCheckState,
} from '../types/studio';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { generateDesktopInstallerScript } from '../utils/studioLogic';

interface ToolchainModalProps {
  open: boolean;
  onClose: () => void;
  tools: ToolchainItem[];
  detailedToolProbes: DetailedToolProbe[];
  probingTools: boolean;
  toolsProbedAt: string | null;
  project: ProjectState;
  onToggleTool: (id: string) => void;
  onRunFullToolProbe: () => Promise<void>;
}

const CATEGORY_LABELS: Record<ToolchainItem['category'], string> = {
  engine: 'محركات الفيديو والتركيب',
  motion: 'الحركة والرسوم الكرتونية',
  audio: 'الصوت والمحاذاة تحت الثانية',
  skills: 'مهارات الإخراج والهوية البصرية',
  export: 'التصدير والأدوات المحلية',
};

function getStateDisplay(state: ToolCheckState) {
  switch (state) {
    case 'connected':
      return {
        label: 'موجودة ومربوطة',
        className: 'text-emerald-400',
        dotClass: 'bg-emerald-500',
        icon: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />,
      };
    case 'link_error':
      return {
        label: 'مشكلة ربط',
        className: 'text-amber-400',
        dotClass: 'bg-amber-500',
        icon: <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />,
      };
    case 'missing':
      return {
        label: 'غير موجودة',
        className: 'text-rose-400',
        dotClass: 'bg-rose-500',
        icon: <XCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />,
      };
    default:
      return {
        label: 'لم تُفحص بعد',
        className: 'text-slate-500',
        dotClass: 'bg-slate-600',
        icon: <CircleDashed className="h-3.5 w-3.5 text-slate-500 shrink-0" />,
      };
  }
}

export function ToolchainModal({
  open,
  onClose,
  tools,
  detailedToolProbes,
  probingTools,
  toolsProbedAt,
  project,
  onToggleTool,
  onRunFullToolProbe,
}: ToolchainModalProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [pwaNotice, setPwaNotice] = useState<string | null>(null);

  if (!open) return null;

  const probeById = new Map(detailedToolProbes.map((p) => [p.id, p]));
  const enabledNames = tools
    .filter((t) => t.includedInPipeline)
    .map((t) => t.name);

  const connectedCount = detailedToolProbes.filter((p) => p.state === 'connected').length;
  const linkErrorCount = detailedToolProbes.filter((p) => p.state === 'link_error').length;
  const missingCount = detailedToolProbes.filter((p) => p.state === 'missing').length;

  const handlePwaInstall = async () => {
    setPwaNotice(null);
    const accepted = await install();
    if (accepted) {
      setPwaNotice('تم تثبيت «لو ستوديو» كتطبيق مستقل بأيقونة على جهازك.');
    }
  };

  const downloadTextFile = (filename: string, content: string, mime = 'text/plain') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const categories: ToolchainItem['category'][] = [
    'engine',
    'motion',
    'audio',
    'export',
    'skills',
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="حزمة الأدوات والتثبيت المحلي"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#131A26] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              الأدوات والتثبيت المحلي
            </h2>
            <p className="text-xs text-slate-400">
              افحص حالة الأدوات الفعلية على الجهاز بدون مؤشرات وهمية، وثبّت التطبيق بأيقونة مستقلة.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الأدوات"
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* App Install Card with Icon */}
          <div className="rounded-xl border border-teal-500/30 bg-[#0B0F17] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <img
                  src="/icon.svg"
                  alt="أيقونة تطبيق لو ستوديو"
                  className="h-12 w-12 rounded-xl border border-white/15 bg-amber-500 shrink-0 shadow-lg"
                />
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-white">
                    تثبيت الأداة كتطبيق مستقل بأيقونة
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                    يعمل بنافذة مستقلة تماماً مثل برامج سطح المكتب، مع إنشاء اختصار أيقونة عند استخدام مشغّل Windows أو Mac/Linux.
                  </p>
                </div>
              </div>

              {isInstalled ? (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-300 whitespace-nowrap shrink-0">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>مثبّت كتطبيق مستقل</span>
                </div>
              ) : isInstallable ? (
                <button
                  type="button"
                  onClick={handlePwaInstall}
                  className="flex h-10 items-center gap-2 rounded-lg bg-teal-500 px-5 font-display text-sm font-bold text-slate-950 transition-colors hover:bg-teal-400 whitespace-nowrap shrink-0"
                >
                  <MonitorDown className="h-4 w-4" />
                  <span>تثبيت التطبيق الآن</span>
                </button>
              ) : isIOS ? (
                <button
                  type="button"
                  onClick={() => setShowIosGuide((v) => !v)}
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-teal-500/40 bg-teal-500/10 px-4 text-xs font-bold text-teal-300 hover:bg-teal-500/20 whitespace-nowrap shrink-0"
                >
                  <MonitorDown className="h-3.5 w-3.5" />
                  <span>طريقة التثبيت على iOS</span>
                </button>
              ) : (
                <span className="text-xs text-slate-400">
                  متاح التثبيت عبر أيقونة شريط العنوان أو سكربت سطح المكتب أدناه
                </span>
              )}
            </div>

            {showIosGuide && !isInstalled && (
              <p className="mt-3 rounded-lg border border-white/[0.08] bg-[#131A26] px-3.5 py-2.5 text-xs text-slate-200 leading-relaxed">
                في متصفح Safari على iPhone أو iPad: اضغط زر المشاركة (Share) ثم اختر «إضافة إلى الشاشة الرئيسية» ليظهر تطبيق «لو ستوديو» بأيقونته الخاصة.
              </p>
            )}

            {pwaNotice && (
              <p className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
                {pwaNotice}
              </p>
            )}
          </div>

          {/* Honest Real Device Probe Banner */}
          <div className="flex flex-col gap-4 rounded-xl border border-white/10 bg-[#0B0F17] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Terminal className="mt-0.5 h-5 w-5 text-amber-400 shrink-0" />
                <div>
                  <h3 className="font-display text-sm font-bold text-white">
                    تشغيل وفحص الأدوات الفعلية ({enabledNames.length} ضمن المسار)
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {toolsProbedAt
                      ? `نتيجة الفحص الأخير: ${connectedCount} متصلة · ${linkErrorCount} مشكلة ربط · ${missingCount} غير موجودة`
                      : 'لم يُنفَّذ أي فحص بعد — اضغط الزر للتحقق الحقيقي من الجهاز.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onRunFullToolProbe}
                disabled={probingTools}
                className="flex h-10 items-center gap-2 rounded-lg bg-amber-500 px-5 font-display text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {probingTools ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4 fill-current" />
                )}
                <span>تشغيل وفحص الأدوات</span>
              </button>
            </div>

            {/* Downloadable desktop launchers */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    'install-and-run.bat',
                    generateDesktopInstallerScript('windows', enabledNames)
                  )
                }
                className="flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>مشغّل Windows (.bat)</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    'install-and-run.sh',
                    generateDesktopInstallerScript('unix', enabledNames)
                  )
                }
                className="flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>مشغّل Mac / Linux (.sh)</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    'law-studio-project-bundle.json',
                    JSON.stringify(
                      {
                        exportedAt: new Date().toISOString(),
                        enabledTools: enabledNames,
                        project: {
                          topic: project.topic,
                          durationMs: project.audio.durationMs,
                          beats: project.beats,
                          words: project.words,
                          scenes: project.scenes,
                        },
                      },
                      null,
                      2
                    ),
                    'application/json'
                  )
                }
                className="flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>تصدير حزمة المشروع (JSON)</span>
              </button>
            </div>
          </div>

          {/* Categorized Toolchain List with REAL probe states (never fake active badges!) */}
          <div className="space-y-5">
            {categories.map((cat) => {
              const items = tools.filter((t) => t.category === cat);
              return (
                <div key={cat}>
                  <h3 className="mb-2.5 text-xs font-bold text-slate-400">
                    {CATEGORY_LABELS[cat]}
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {items.map((item) => {
                      const probe = probeById.get(item.id);
                      const isSkillTemplate = item.category === 'skills';
                      const display = isSkillTemplate
                        ? {
                            label: 'قالب توجيه داخلي',
                            className: 'text-slate-400',
                            dotClass: 'bg-slate-600',
                            icon: null,
                          }
                        : getStateDisplay(probe?.state ?? 'untested');

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onToggleTool(item.id)}
                          className={`flex items-start justify-between gap-3 rounded-lg border p-3.5 text-right transition-colors ${
                            item.includedInPipeline
                              ? 'border-white/20 bg-[#131A26]'
                              : 'border-white/[0.06] bg-[#0B0F17] opacity-75 hover:opacity-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white">
                              <span className={`h-2 w-2 rounded-full shrink-0 ${display.dotClass}`} />
                              <span className="font-mono" dir="ltr">{item.name}</span>
                              <span className="text-slate-600">·</span>
                              <span className={`text-[10px] font-semibold ${display.className}`}>
                                {display.label}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                              {probe && probe.state !== 'untested'
                                ? probe.detailArabic
                                : item.roleArabic}
                            </p>
                          </div>

                          <div
                            className={`mt-0.5 h-5 w-5 rounded border flex items-center justify-center shrink-0 ${
                              item.includedInPipeline
                                ? 'border-amber-400 bg-amber-500 text-slate-950'
                                : 'border-white/20 bg-transparent'
                            }`}
                          >
                            {item.includedInPipeline && (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
