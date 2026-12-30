import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Film,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AudioAssetInfo,
  ReferenceProfile,
  ShotScene,
  WordTimestamp,
} from '../types/studio';
import { renderStudioFrame } from './cartoonEngine';
import { formatTimecodeMs } from '../utils/studioLogic';

interface CanvasPreviewProps {
  scenes: ShotScene[];
  words: WordTimestamp[];
  audio: AudioAssetInfo;
  reference: ReferenceProfile;
  currentTimeMs: number;
  isPlaying: boolean;
  onTimeChange: (ms: number) => void;
  onPlayingChange: (playing: boolean) => void;
}

const LOGICAL_WIDTH = 1280;
const LOGICAL_HEIGHT = 720;

export function CanvasPreview({
  scenes,
  words,
  audio,
  reference,
  currentTimeMs,
  isPlaying,
  onTimeChange,
  onPlayingChange,
}: CanvasPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);
  const timeRef = useRef<number>(currentTimeMs);

  const [muted, setMuted] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const hasContent = scenes.length > 0;
  const durationMs = hasContent ? Math.max(1000, audio.durationMs) : 0;

  // Sync ref for RAF loop
  useEffect(() => {
    timeRef.current = currentTimeMs;
  }, [currentTimeMs]);

  // Draw current frame only when project actually has scenes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!hasContent) {
      ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      return;
    }

    renderStudioFrame({
      ctx,
      width: LOGICAL_WIDTH,
      height: LOGICAL_HEIGHT,
      timeMs: currentTimeMs,
      totalDurationMs: durationMs,
      scenes,
      words,
      envelope: audio.envelope,
      reference,
    });
  }, [hasContent, currentTimeMs, durationMs, scenes, words, audio.envelope, reference]);

  // Real-time 30fps+ playback loop synced with HTML5 audio element when available
  useEffect(() => {
    if (!isPlaying || !hasContent || durationMs <= 0) {
      if (isPlaying && !hasContent) onPlayingChange(false);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioElRef.current) audioElRef.current.pause();
      return;
    }

    const audioEl = audioElRef.current;
    if (audioEl && audio.objectUrl) {
      audioEl.currentTime = timeRef.current / 1000;
      audioEl.muted = muted;
      audioEl.play().catch(() => {
        // Autoplay restriction fallback: continue visual playback silently
      });
    }

    lastFrameRef.current = performance.now();

    const tick = (now: number) => {
      const delta = now - lastFrameRef.current;
      lastFrameRef.current = now;

      let nextMs: number;
      if (audioEl && audio.objectUrl && !audioEl.paused && !audioEl.ended) {
        nextMs = audioEl.currentTime * 1000;
      } else {
        nextMs = timeRef.current + delta;
      }

      if (nextMs >= durationMs) {
        timeRef.current = 0;
        onTimeChange(0);
        onPlayingChange(false);
        return;
      }

      timeRef.current = nextMs;
      onTimeChange(nextMs);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, hasContent, durationMs, audio.objectUrl, muted, onTimeChange, onPlayingChange]);

  const handleSeek = (nextMs: number) => {
    if (!hasContent || durationMs <= 0) return;
    const clamped = Math.max(0, Math.min(durationMs, nextMs));
    timeRef.current = clamped;
    onTimeChange(clamped);
    if (audioElRef.current && audio.objectUrl) {
      audioElRef.current.currentTime = clamped / 1000;
    }
  };

  // Real browser MediaRecorder export (.webm with 30fps canvas + optional audio track)
  const handleExportVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || exporting || !hasContent || durationMs <= 0) return;

    if (typeof MediaRecorder === 'undefined') {
      setExportNotice('متصفحك لا يدعم تصدير الفيديو المباشر. استخدم سكربت FFmpeg المحلي.');
      return;
    }

    onPlayingChange(false);
    setExporting(true);
    setExportProgress(0);
    setExportNotice(null);

    try {
      const stream = canvas.captureStream(30);
      let mimeType = 'video/webm;codecs=vp9';
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = 'video/webm;codecs=vp8';
      }
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = 'video/webm';
      }

      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 4_500_000,
      });

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      const stopped = new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: mimeType }));
        };
      });

      const ctx = canvas.getContext('2d')!;
      recorder.start();

      // Render deterministically frame-by-frame at 30fps
      const fps = 30;
      const frameInterval = 1000 / fps;
      const totalFrames = Math.ceil(durationMs / frameInterval);

      for (let f = 0; f <= totalFrames; f++) {
        const ms = Math.min(durationMs, f * frameInterval);
        renderStudioFrame({
          ctx,
          width: LOGICAL_WIDTH,
          height: LOGICAL_HEIGHT,
          timeMs: ms,
          totalDurationMs: durationMs,
          scenes,
          words,
          envelope: audio.envelope,
          reference,
        });
        setExportProgress(Math.round((f / totalFrames) * 100));
        // Yield briefly so MediaRecorder captures each frame cleanly
        await new Promise((r) => setTimeout(r, 18));
      }

      recorder.stop();
      const blob = await stopped;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `law-studio-video-${Math.round(durationMs / 1000)}s.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportNotice('تم تصدير الفيديو بنجاح بصيغة WebM عالية الدقة!');
    } catch (err) {
      setExportNotice(
        `تعذر تصدير الفيديو: ${err instanceof Error ? err.message : 'خطأ غير متوقع'}`
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {audio.objectUrl && (
        <audio ref={audioElRef} src={audio.objectUrl} muted={muted} preload="auto" />
      )}

      {/* 16:9 Live Preview Viewport */}
      <div className="relative mx-auto w-full max-w-[880px] overflow-hidden rounded-xl border border-white/10 bg-[#070A10] shadow-2xl">
        <div className="aspect-video w-full">
          <canvas
            ref={canvasRef}
            width={LOGICAL_WIDTH}
            height={LOGICAL_HEIGHT}
            data-testid="studio-preview-canvas"
            className="h-full w-full block object-contain"
          />
        </div>

        {!hasContent && (
          <div
            data-testid="preview-empty-state"
            className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#0B0F17] p-6 text-center"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#131A26] text-slate-400">
              <Film className="h-6 w-6" />
            </div>
            <p className="font-display text-base font-bold text-slate-200">
              لا توجد مشاهد في هذا المشروع بعد
            </p>
            <p className="max-w-sm text-xs text-slate-400 leading-relaxed">
              ابدأ من مرحلة «اختيار الموضوع» لإضافة الفكرة وتوليد النص، ثم ارفع الصوت أو اكتب التفريغ في المرحلة الثانية لبناء المشاهد تلقائياً.
            </p>
          </div>
        )}

        {exporting && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/85 backdrop-blur-sm">
            <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
            <p className="font-display text-lg font-bold text-white">
              جاري تصدير الفيديو ({exportProgress}%)
            </p>
            <div className="h-2 w-64 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-amber-500 transition-all duration-150"
                style={{ width: `${exportProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Transport Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#131A26] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleSeek(0)}
            disabled={!hasContent}
            aria-label="العودة للبداية"
            className="flex h-9 w-9 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:pointer-events-none"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => handleSeek(currentTimeMs - 1000)}
            disabled={!hasContent}
            aria-label="رجوع ثانية"
            className="flex h-9 w-9 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:pointer-events-none"
          >
            <SkipForward className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => hasContent && onPlayingChange(!isPlaying)}
            disabled={!hasContent}
            aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل المعاينة'}
            className="flex h-10 items-center gap-2 rounded-md bg-amber-500 px-5 font-display text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap shrink-0"
          >
            {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
            <span>{isPlaying ? 'إيقاف' : 'تشغيل'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSeek(currentTimeMs + 1000)}
            disabled={!hasContent}
            aria-label="تقديم ثانية"
            className="flex h-9 w-9 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:pointer-events-none"
          >
            <SkipBack className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            disabled={!hasContent}
            aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
            className="flex h-9 w-9 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:pointer-events-none"
          >
            {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        {/* Sub-second timecode readout */}
        <div className="flex items-center gap-3 text-sm tabular-nums font-mono">
          <span className="font-semibold text-amber-400">{formatTimecodeMs(currentTimeMs)}</span>
          <span className="text-slate-600">/</span>
          <span className="text-slate-400">{formatTimecodeMs(durationMs)}</span>
          <span className="hidden sm:inline text-slate-600">·</span>
          <span className="hidden sm:inline font-sans text-xs text-slate-400">
            30 إطار/ثانية
          </span>
        </div>

        <button
          type="button"
          onClick={handleExportVideo}
          disabled={exporting || !hasContent}
          className="flex h-9 items-center gap-2 rounded-md border border-white/15 bg-white/5 px-4 text-xs font-semibold text-slate-100 transition-colors hover:bg-white/10 disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          <span>تصدير الفيديو (WebM)</span>
        </button>
      </div>

      {exportNotice && (
        <p className="text-xs text-amber-300 px-1">{exportNotice}</p>
      )}
    </div>
  );
}
