import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  ArrowLeft,
  AudioLines,
  FileText,
  Loader2,
  Mic,
  Upload,
  Wand2,
} from 'lucide-react';
import type { AudioAssetInfo, WordTimestamp } from '../types/studio';
import {
  alignWordsToAudio,
  formatTimecodeMs,
} from '../utils/studioLogic';

interface AudioStageProps {
  audio: AudioAssetInfo;
  rawTranscript: string;
  words: WordTimestamp[];
  defaultNarrator: string;
  currentTimeMs: number;
  onAudioUpdate: (audio: AudioAssetInfo) => void;
  onTranscriptUpdate: (raw: string, alignedWords: WordTimestamp[]) => void;
  onWordsUpdate: (words: WordTimestamp[]) => void;
  onSeek: (ms: number) => void;
  onNextStage: () => void;
}

function extractEnvelope(buffer: AudioBuffer, bins = 96): number[] {
  const channel = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(channel.length / bins));
  const raw: number[] = [];
  let maxVal = 0.001;

  for (let i = 0; i < bins; i++) {
    const start = i * blockSize;
    let sumSq = 0;
    const end = Math.min(channel.length, start + blockSize);
    for (let j = start; j < end; j++) {
      sumSq += channel[j] * channel[j];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    raw.push(rms);
    if (rms > maxVal) maxVal = rms;
  }

  return raw.map((v) => Number((v / maxVal).toFixed(3)));
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function AudioStage({
  audio,
  rawTranscript,
  words,
  defaultNarrator,
  currentTimeMs,
  onAudioUpdate,
  onTranscriptUpdate,
  onWordsUpdate,
  onSeek,
  onNextStage,
}: AudioStageProps) {
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const transcriptInputRef = useRef<HTMLInputElement | null>(null);

  const [transcribing, setTranscribing] = useState(false);
  const [generatingTts, setGeneratingTts] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const decodeAndSaveAudio = async (
    fileOrBlob: Blob,
    name: string,
    mimeType: string,
    source: AudioAssetInfo['source']
  ) => {
    const arrayBuf = await fileOrBlob.arrayBuffer();
    const audioCtx = new (window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    let durationMs = audio.durationMs;
    let sampleRate = 44100;
    let envelope = audio.envelope;

    try {
      const decoded = await audioCtx.decodeAudioData(arrayBuf.slice(0));
      durationMs = Math.max(1000, Math.round(decoded.duration * 1000));
      sampleRate = decoded.sampleRate;
      envelope = extractEnvelope(decoded, 96);
    } finally {
      await audioCtx.close().catch(() => {});
    }

    const base64Data = arrayBufferToBase64(arrayBuf);
    const objectUrl = URL.createObjectURL(fileOrBlob);
    const updated: AudioAssetInfo = {
      name,
      durationMs,
      sampleRate,
      objectUrl,
      source,
      envelope,
      mimeType,
      base64Data,
    };

    onAudioUpdate(updated);
    const realigned = alignWordsToAudio(rawTranscript, durationMs, envelope, defaultNarrator);
    onTranscriptUpdate(rawTranscript, realigned);
    setStatusMsg(
      `تم تحليل الصوت بنجاح: ${formatTimecodeMs(durationMs)} · أعيدت محاذاة ${realigned.length} كلمة بدقة أجزاء الثانية.`
    );
  };

  const handleAudioFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await decodeAndSaveAudio(
        file,
        file.name,
        file.type || 'audio/mp3',
        'uploaded'
      );
    } catch {
      setErrorMsg('تعذر قراءة الملف الصوتي. تأكد أنه بصيغة MP3 أو WAV أو M4A أو WebM.');
    }
  };

  const handleTranscriptFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const targetDuration = audio.durationMs > 0 ? audio.durationMs : 10000;
    const aligned = alignWordsToAudio(text, targetDuration, audio.envelope, defaultNarrator);
    onTranscriptUpdate(text, aligned);
    setStatusMsg(`تم استيراد التفريغ (${aligned.length} كلمة) ومزامنته مع الصوت.`);
  };

  const handleTranscriptTextChange = (nextText: string) => {
    const targetDuration = audio.durationMs > 0 ? audio.durationMs : 10000;
    const aligned = alignWordsToAudio(nextText, targetDuration, audio.envelope, defaultNarrator);
    onTranscriptUpdate(nextText, aligned);
  };

  const handleAutoTranscribe = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!audio.base64Data) {
      setErrorMsg('ارفع ملفاً صوتياً أولاً (أو ولّد صوتاً تجريبياً) لتفعيل التفريغ التلقائي.');
      return;
    }
    setTranscribing(true);
    try {
      const res = await fetch('/api/transcribe-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: audio.base64Data,
          mimeType: audio.mimeType || 'audio/mp3',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل التفريغ الصوتي التلقائي');
      const aligned = alignWordsToAudio(
        data.transcript || '',
        audio.durationMs,
        audio.envelope,
        defaultNarrator
      );
      onTranscriptUpdate(data.transcript || '', aligned);
      setStatusMsg(`تم التفريغ عبر ${data.modelUsed} ومحاذاة ${aligned.length} كلمة.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر التفريغ الصوتي');
    } finally {
      setTranscribing(false);
    }
  };

  const handleGenerateBuiltInVoice = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!rawTranscript.trim()) {
      setErrorMsg('أضف نصاً أولاً لتحويله إلى صوت.');
      return;
    }
    setGeneratingTts(true);
    try {
      const res = await fetch('/api/generate-tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: rawTranscript, voice: 'Charon' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر توليد الصوت');

      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
      await decodeAndSaveAudio(blob, 'تعليق صوتي تلقائي (AI).wav', 'audio/wav', 'tts_generated');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر توليد الصوت');
    } finally {
      setGeneratingTts(false);
    }
  };

  const handleNudgeWord = (wordId: string, deltaMs: number) => {
    const next = words.map((w) => {
      if (w.id !== wordId) return w;
      const startMs = Math.max(0, w.startMs + deltaMs);
      const endMs = Math.min(audio.durationMs, Math.max(startMs + 60, w.endMs + deltaMs));
      return { ...w, startMs, endMs };
    });
    onWordsUpdate(next);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-bold text-white">
            02. الصوت والتفريغ الصوتي الدقيق
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            ضع ملف الصوت بجانب التفريغ النصي (حتى بدون أوقات)، وستقوم الأداة بقياس سرعة المتحدث وتوزيع كل كلمة بدقة أجزاء من الثانية.
          </p>
        </div>
        <button
          type="button"
          onClick={onNextStage}
          className="flex h-9 items-center gap-1.5 rounded-lg bg-amber-500 px-4 font-display text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0"
        >
          <span>بناء الفيديو</span>
          <ArrowLeft className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Side-by-side panels as requested */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Panel 1: Audio upload & waveform */}
        <div className="flex flex-col gap-4 rounded-xl border border-white/[0.08] bg-[#131A26] p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AudioLines className="h-4 w-4 text-teal-400" />
              <h3 className="font-display text-sm font-bold text-white">خانة الصوت</h3>
            </div>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {formatTimecodeMs(audio.durationMs)}
            </span>
          </div>

          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*"
            onChange={handleAudioFileChange}
            className="hidden"
          />

          <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-white/15 bg-[#0B0F17] p-5 text-center">
            <p className="text-sm font-medium text-slate-200 truncate max-w-full">
              {audio.name || 'لم يتم رفع ملف صوتي بعد'}
            </p>
            <div className="flex h-12 w-full items-center justify-center gap-[2px] px-1">
              {audio.envelope.length === 0 ? (
                <span className="text-xs text-slate-600">
                  ارفع ملفاً صوتياً أو ولّد تعليقاً لعرض الموجة الصوتية
                </span>
              ) : (
                audio.envelope.map((v, i) => (
                  <div
                    key={i}
                    className="flex-1 rounded-full bg-teal-400/75"
                    style={{ height: `${Math.max(12, v * 92)}%` }}
                  />
                ))
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                className="flex h-9 items-center gap-2 rounded-lg bg-teal-500 px-4 text-xs font-bold text-slate-950 transition-colors hover:bg-teal-400 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>رفع ملف صوتي</span>
              </button>

              <button
                type="button"
                onClick={handleGenerateBuiltInVoice}
                disabled={generatingTts}
                className="flex h-9 items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {generatingTts ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Mic className="h-3.5 w-3.5 text-amber-400" />
                )}
                <span>توليد صوت مباشر</span>
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500">
            يدعم MP3، WAV، M4A، WebM. تُحلّل الطاقة الصوتية والتوقفات محلياً لتوقيت كل كلمة تحت الثانية.
          </p>
        </div>

        {/* Panel 2: Transcript input (raw, SRT, VTT, JSON) */}
        <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#131A26] p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-amber-400" />
              <h3 className="font-display text-sm font-bold text-white">خانة التفريغ الصوتي</h3>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                ref={transcriptInputRef}
                type="file"
                accept=".txt,.srt,.vtt,.json"
                onChange={handleTranscriptFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => transcriptInputRef.current?.click()}
                className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                استيراد SRT/TXT
              </button>
              <button
                type="button"
                onClick={handleAutoTranscribe}
                disabled={transcribing}
                className="flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-400/35 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {transcribing ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Wand2 className="h-3 w-3" />
                )}
                <span>تفريغ تلقائي</span>
              </button>
            </div>
          </div>

          <textarea
            aria-label="نص التفريغ الصوتي"
            rows={7}
            value={rawTranscript}
            onChange={(e) => handleTranscriptTextChange(e.target.value)}
            placeholder="الصق النص أو ملف SRT/VTT أو JSON هنا... حتى لو لم يحتوِ على ثوانٍ، ستُحسب أجزاء الثانية تلقائياً."
            className="w-full flex-1 resize-none rounded-lg border border-white/10 bg-[#0B0F17] px-3.5 py-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
          />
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

      {/* Sub-second word-level alignment matrix */}
      <div className="rounded-xl border border-white/[0.08] bg-[#131A26] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-white">
              خريطة نطق الكلمات (دقة أجزاء من الثانية)
            </h3>
            <p className="text-xs text-slate-400">
              انقر على أي كلمة لقفز المعاينة إلى لحظة نطقها بالضبط أو عدّل توقيتها ±100ms
            </p>
          </div>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {words.length} كلمة
          </span>
        </div>

        {words.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/10 bg-[#0B0F17] py-6 text-center text-xs text-slate-500">
            لا توجد كلمات مفرّغة بعد. اكتب أو استورد التفريغ النصي بالخانة أعلاه لعرض التوقيت الدقيق لكل كلمة.
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 max-h-56 overflow-y-auto pr-1">
            {words.map((w) => {
              const isActive = currentTimeMs >= w.startMs && currentTimeMs < w.endMs;
              return (
                <div
                  key={w.id}
                  className={`group flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                    isActive
                      ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                      : 'border-white/[0.08] bg-[#0B0F17] text-slate-200 hover:border-white/25'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSeek(w.startMs + 10)}
                    className="font-display font-bold text-white hover:text-amber-300"
                  >
                    {w.word}
                  </button>
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {(w.startMs / 1000).toFixed(2)}s
                  </span>
                  <div className="hidden group-hover:flex items-center gap-0.5 text-[10px]">
                    <button
                      type="button"
                      aria-label={`تقديم ${w.word} 100 ملي ثانية`}
                      onClick={() => handleNudgeWord(w.id, -100)}
                      className="rounded px-1 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      aria-label={`تأخير ${w.word} 100 ملي ثانية`}
                      onClick={() => handleNudgeWord(w.id, 100)}
                      className="rounded px-1 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
