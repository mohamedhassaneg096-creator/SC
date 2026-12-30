import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileDiff,
  FileMinus2,
  FilePlus2,
  GitBranch,
  Loader2,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { SmartUpdateApplyResult, SmartUpdateReport } from '../types/studio';
import { generateSmartUpdateScript } from '../utils/studioLogic';

interface UpdatesModalProps {
  open: boolean;
  onClose: () => void;
  repoUrl: string;
  branch: string;
  onRepoChange: (repo: string) => void;
  onBranchChange: (branch: string) => void;
}

export function UpdatesModal({
  open,
  onClose,
  repoUrl,
  branch,
  onRepoChange,
  onBranchChange,
}: UpdatesModalProps) {
  const [checking, setChecking] = useState(false);
  const [applyPhase, setApplyPhase] = useState<'idle' | 'applying' | 'restarting' | 'reloading'>('idle');
  const [applyNotice, setApplyNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<SmartUpdateReport | null>(null);
  const [applyDeletes, setApplyDeletes] = useState(true);
  const [activeFilter, setActiveFilter] = useState<'all' | 'added' | 'modified' | 'deleted'>('all');

  if (!open) return null;

  const isBusy = checking || applyPhase !== 'idle';

  const waitForRestartAndReload = async (previousBootId: string, restartMode: 'self' | 'reload') => {
    if (restartMode === 'reload') {
      setApplyPhase('reloading');
      setApplyNotice('تم تطبيق التحديث! جاري إعادة تحميل الواجهة...');
      setTimeout(() => window.location.reload(), 900);
      return;
    }

    setApplyPhase('restarting');
    setApplyNotice('جاري إغلاق الأداة وإعادة تشغيلها تلقائياً لتطبيق التحديث...');
    const deadline = Date.now() + 45000;

    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1200));
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (res.ok) {
          const health = (await res.json()) as { ok?: boolean; bootId?: string };
          if (health.ok && (!previousBootId || (health.bootId && health.bootId !== previousBootId))) {
            setApplyPhase('reloading');
            setApplyNotice('تم إعادة تشغيل الأداة بنجاح! جاري تحديث الواجهة...');
            setTimeout(() => window.location.reload(), 500);
            return;
          }
        }
      } catch {
        // Server is expected to briefly drop connections during self-restart
      }
    }

    setApplyPhase('idle');
    setApplyNotice(null);
    setErrorMsg('تم تطبيق التحديث وإرسال أمر إعادة التشغيل، لكن استغرقت العودة وقتاً أطول من المعتاد. أعد فتح الصفحة بعد لحظات.');
  };

  const handleApplyUpdate = async () => {
    if (!report || isBusy) return;
    setErrorMsg(null);
    setApplyNotice('جاري تنزيل وتطبيق الملفات المتغيّرة فقط...');
    setApplyPhase('applying');

    try {
      const res = await fetch('/api/updates/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoUrl: `${report.owner}/${report.repo}`,
          branch: report.branch,
          applyDeletes,
        }),
      });
      const data = (await res.json()) as SmartUpdateApplyResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تطبيق التحديث الذكي.');
      }

      if (!data.restarting) {
        setApplyPhase('idle');
        setApplyNotice(data.messageArabic || 'الأداة محدّثة بالكامل بالفعل.');
        return;
      }

      await waitForRestartAndReload(data.previousBootId, data.restartMode);
    } catch (err) {
      setApplyPhase('idle');
      setApplyNotice(null);
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تطبيق التحديث وإعادة التشغيل.');
    }
  };

  const handleCheckUpdates = async () => {
    setErrorMsg(null);
    setApplyNotice(null);
    if (!repoUrl.trim()) {
      setErrorMsg('أدخل رابط مستودع GitHub أو اسم المستودع بصيغة owner/repo أولاً.');
      return;
    }
    setChecking(true);
    try {
      const res = await fetch('/api/updates/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoUrl: repoUrl.trim(),
          branch: branch.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر فحص التحديثات من GitHub');
      setReport(data as SmartUpdateReport);
      setActiveFilter('all');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر الاتصال بخادم GitHub');
    } finally {
      setChecking(false);
    }
  };

  const downloadFile = (filename: string, content: string, mime = 'text/plain') => {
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

  const totalChanges = report
    ? report.added.length + report.modified.length + report.deleted.length
    : 0;

  const visibleFiles = report
    ? [
        ...(activeFilter === 'all' || activeFilter === 'added' ? report.added : []),
        ...(activeFilter === 'all' || activeFilter === 'modified' ? report.modified : []),
        ...(activeFilter === 'all' || activeFilter === 'deleted' ? report.deleted : []),
      ]
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="التحديثات الذكية من GitHub"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#131A26] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-500/15 text-teal-400">
              <GitBranch className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                التحديثات الذكية من GitHub
              </h2>
              <p className="text-xs text-slate-400">
                يفحص الفروقات فقط (الجديدة، المعدّلة، والمحذوفة) ويحدّثها دون إعادة تثبيت الأداة بالكامل.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة التحديثات"
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Repo source input */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0F17] p-5 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <label className="sm:col-span-3 flex flex-col gap-1.5 text-xs text-slate-300">
                <span>رابط أو اسم مستودع GitHub (المصدر)</span>
                <input
                  type="text"
                  dir="ltr"
                  aria-label="رابط أو اسم مستودع GitHub"
                  value={repoUrl}
                  onChange={(e) => onRepoChange(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  className="rounded-lg border border-white/10 bg-[#131A26] px-3.5 py-2.5 font-mono text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs text-slate-300">
                <span>الفرع (اختياري)</span>
                <input
                  type="text"
                  dir="ltr"
                  value={branch}
                  onChange={(e) => onBranchChange(e.target.value)}
                  placeholder="main"
                  className="rounded-lg border border-white/10 bg-[#131A26] px-3.5 py-2.5 font-mono text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={applyDeletes}
                  onChange={(e) => setApplyDeletes(e.target.checked)}
                  className="h-4 w-4 rounded border-white/20 bg-[#131A26] accent-amber-500"
                />
                <span>إزالة الملفات المحلية التي تم حذفها من المستودع تلقائياً</span>
              </label>

              <button
                type="button"
                onClick={handleCheckUpdates}
                disabled={isBusy}
                className="flex h-10 items-center gap-2 rounded-lg bg-amber-500 px-5 font-display text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {checking ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span>فحص التغييرات الذكي</span>
              </button>
            </div>

            {applyPhase !== 'idle' && (
              <div
                data-testid="update-restart-banner"
                className="flex items-center gap-3 rounded-lg border border-teal-500/35 bg-teal-500/10 px-4 py-3 text-xs text-teal-100"
              >
                <Loader2 className="h-4 w-4 animate-spin text-teal-400 shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold text-white">
                    {applyPhase === 'applying'
                      ? 'تطبيق التحديث الذكي...'
                      : applyPhase === 'restarting'
                        ? 'إعادة تشغيل الأداة تلقائياً...'
                        : 'إعادة تحميل الواجهة...'}
                  </p>
                  {applyNotice && <p className="mt-0.5 text-teal-200">{applyNotice}</p>}
                </div>
              </div>
            )}

            {applyPhase === 'idle' && applyNotice && (
              <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                {applyNotice}
              </p>
            )}

            {errorMsg && (
              <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {errorMsg}
              </p>
            )}
          </div>

          {/* Empty state */}
          {!report && !checking && (
            <div className="rounded-xl border border-dashed border-white/10 bg-[#0B0F17]/60 px-6 py-10 text-center">
              <p className="font-display text-sm font-bold text-slate-200">
                أدخل مصدر GitHub واضغط «فحص التغييرات الذكي»
              </p>
              <p className="mt-1.5 text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                ستُقارَن بصمات SHA لكل ملف محلي مع نسخة المستودع السحابية، ليتم تحديث الملفات المتغيرة وحذف الملفات الملغاة فقط مع تخطي كل الملفات المتطابقة.
              </p>
            </div>
          )}

          {/* Smart Delta Report */}
          {report && (
            <div className="space-y-4">
              {/* Summary Strip */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0B0F17] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                  <div>
                    <div className="flex items-center gap-2 font-mono text-sm font-bold text-white" dir="ltr">
                      <span>{report.owner}/{report.repo}</span>
                      <span className="text-slate-500">·</span>
                      <span className="text-teal-400">{report.branch}</span>
                      <span className="text-slate-500">·</span>
                      <span className="text-amber-400">{report.remoteCommitSha}</span>
                    </div>
                    {report.remoteCommitMessage && (
                      <p className="mt-1 text-xs text-slate-400">
                        آخر تعديل: {report.remoteCommitMessage}
                      </p>
                    )}
                  </div>

                  <span
                    className={`text-xs font-semibold ${
                      totalChanges === 0 ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {totalChanges === 0
                      ? 'الأداة محدّثة بالكامل'
                      : `${totalChanges} ملف يحتاج مزامنة ذكية`}
                  </span>
                </div>

                {/* Counts */}
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                  <div className="rounded-lg bg-[#131A26] p-3">
                    <span className="text-slate-400">جديدة</span>
                    <p className="mt-1 font-mono text-lg font-bold text-emerald-400 tabular-nums">
                      <span dir="ltr" className="inline-block">+{report.added.length}</span>
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#131A26] p-3">
                    <span className="text-slate-400">معدّلة</span>
                    <p className="mt-1 font-mono text-lg font-bold text-amber-400 tabular-nums">
                      <span dir="ltr" className="inline-block">~{report.modified.length}</span>
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#131A26] p-3">
                    <span className="text-slate-400">محذوفة</span>
                    <p className="mt-1 font-mono text-lg font-bold text-rose-400 tabular-nums">
                      <span dir="ltr" className="inline-block">-{report.deleted.length}</span>
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#131A26] p-3">
                    <span className="text-slate-400">بدون تغيير (تم تخطيها)</span>
                    <p className="mt-1 font-mono text-lg font-bold text-slate-200 tabular-nums">
                      <span dir="ltr" className="inline-block">{report.unchangedCount}</span>
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                  <div className="flex items-center gap-2 text-xs text-slate-300">
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${
                        report.needsDependencyInstall ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    />
                    <span>
                      {report.needsDependencyInstall
                        ? 'ملف package.json تغيّر — سيُشغَّل تثبيت الحزم فقط عند التحديث.'
                        : 'ملف package.json لم يتغيّر — سيتم تخطي إعادة التثبيت بالكامل.'}
                    </span>
                  </div>

                  {totalChanges > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="apply-update-btn"
                        disabled={isBusy}
                        onClick={handleApplyUpdate}
                        className="flex h-9 items-center gap-2 rounded-lg bg-amber-500 px-4 font-display text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        {applyPhase !== 'idle' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCw className="h-3.5 w-3.5" />
                        )}
                        <span>تطبيق التحديث</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          downloadFile(
                            'smart-update.bat',
                            generateSmartUpdateScript(
                              'windows',
                              `${report.owner}/${report.repo}`,
                              report.branch,
                              report,
                              applyDeletes
                            )
                          )
                        }
                        className="flex h-9 items-center gap-1.5 rounded-md bg-teal-500/90 px-3 text-xs font-bold text-slate-950 hover:bg-teal-400 disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>تحديث Windows الذكي (.bat)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          downloadFile(
                            'smart-update.sh',
                            generateSmartUpdateScript(
                              'unix',
                              `${report.owner}/${report.repo}`,
                              report.branch,
                              report,
                              applyDeletes
                            )
                          )
                        }
                        className="flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-100 hover:bg-white/10 whitespace-nowrap shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>تحديث Mac/Linux (.sh)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          downloadFile(
                            'smart-update-manifest.json',
                            JSON.stringify(report, null, 2),
                            'application/json'
                          )
                        }
                        className="flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10 whitespace-nowrap shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>تقرير الفروقات JSON</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* File-by-file Delta List */}
              {totalChanges > 0 && (
                <div className="rounded-xl border border-white/[0.08] bg-[#0B0F17] p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-white">
                      الملفات المتأثرة بالتحديث فقط
                    </h3>
                    <div className="flex items-center gap-1 rounded-lg bg-[#131A26] p-1">
                      {[
                        { id: 'all', label: `الكل (${totalChanges})` },
                        { id: 'added', label: `جديدة (${report.added.length})` },
                        { id: 'modified', label: `معدّلة (${report.modified.length})` },
                        { id: 'deleted', label: `محذوفة (${report.deleted.length})` },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveFilter(tab.id as typeof activeFilter)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            activeFilter === tab.id
                              ? 'bg-amber-500 text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="max-h-64 overflow-y-auto divide-y divide-white/[0.05]">
                    {visibleFiles.slice(0, 120).map((f) => (
                      <div
                        key={`${f.status}-${f.path}`}
                        className="flex items-center justify-between gap-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {f.status === 'added' && (
                            <FilePlus2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                          )}
                          {f.status === 'modified' && (
                            <FileDiff className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                          )}
                          {f.status === 'deleted' && (
                            <FileMinus2 className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                          )}
                          <span className="truncate font-mono text-slate-200" dir="ltr">
                            {f.path}
                          </span>
                        </div>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            f.status === 'added'
                              ? 'text-emerald-400'
                              : f.status === 'modified'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }`}
                        >
                          {f.status === 'added'
                            ? 'إضافة'
                            : f.status === 'modified'
                              ? 'تحديث'
                              : applyDeletes
                                ? 'سيُحذف'
                                : 'محذوف بالمصدر'}
                        </span>
                      </div>
                    ))}
                    {visibleFiles.length > 120 && (
                      <p className="py-2 text-center text-xs text-slate-500">
                        يُعرض أول 120 ملفاً من أصل {visibleFiles.length} — ستُشمل جميعها داخل سكربت التحديث الذكي.
                      </p>
                    )}
                    {visibleFiles.length === 0 && (
                      <p className="py-4 text-center text-xs text-slate-500">
                        لا توجد ملفات ضمن هذا التصنيف.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 text-xs text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>
              يتم حفظ رابط المستودع محلياً، ولا يتم تعديل ملف .env أو بياناتك أو مشاريعك المحفوظة أثناء التحديث الذكي.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
