import type {
  ChatMessageMock,
  SceneTemplate,
  ScriptBeat,
  ShotScene,
  WordTimestamp,
} from '../types/studio';

export interface ParsedToken {
  word: string;
  speaker: string;
  hintStartMs?: number;
  hintEndMs?: number;
}

export interface AutoModelSelection {
  textModel: string;
  fastModel: string;
  transcribeModel: string;
  ttsModel: string;
  policyLabel: string;
}

/**
 * Selects the strongest permitted free/cost-efficient model automatically
 * based on the task category and provider mode without requiring manual model picking.
 */
export function selectAutoModel(
  providerMode: 'google_ai_studio' | 'freellm_router',
  routingPolicy: 'best_free_auto' | 'balanced_auto' = 'best_free_auto'
): AutoModelSelection {
  if (providerMode === 'freellm_router') {
    return {
      textModel: 'gemini-helium',
      fastModel: 'gemini-3.5-flash-lite',
      transcribeModel: 'gemini-3.5-transcribe',
      ttsModel: 'gemini-3.8-flash-lite-tts',
      policyLabel:
        routingPolicy === 'best_free_auto'
          ? 'توجيه تلقائي: الأقوى والأوفر (وضع FreeLLM)'
          : 'توجيه تلقائي: متوازن وسريع (وضع FreeLLM)',
    };
  }

  return {
    textModel: 'gemini-helium',
    fastModel: 'gemini-3.5-flash-lite',
    transcribeModel: 'gemini-3.5-transcribe',
    ttsModel: 'gemini-3.8-flash-lite-tts',
    policyLabel:
      routingPolicy === 'best_free_auto'
        ? 'توجيه تلقائي: أقوى نموذج متاح وأوفر تكلفة'
        : 'توجيه تلقائي: أسرع نموذج متوازن',
  };
}

/**
 * Formats milliseconds into crisp studio timecode MM:SS.cc (centiseconds).
 */
export function formatTimecodeMs(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const centis = Math.floor((safe % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

/**
 * Parses SRT/VTT timestamp strings ("00:00:01,240" or "00:01.240") to milliseconds.
 */
export function parseTimecodeToMs(tc: string): number {
  const normalized = tc.trim().replace(',', '.');
  const parts = normalized.split(':').map((p) => Number.parseFloat(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) {
    return Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000);
  }
  if (parts.length === 2) {
    return Math.round((parts[0] * 60 + parts[1]) * 1000);
  }
  return Math.round(parts[0] * 1000);
}

/**
 * Strips Arabic diacritics only for syllable weight calculation while preserving display text.
 */
export function stripArabicDiacritics(input: string): string {
  return input.replace(/[\u064B-\u065F\u0670]/g, '');
}

/**
 * Parses plain Arabic transcripts, speaker-prefixed lines ("نورة: والله..."),
 * or SRT/VTT subtitles into ordered word tokens.
 */
export function parseTranscriptInput(
  raw: string,
  defaultSpeaker = 'الراوي'
): ParsedToken[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Detect JSON word array format (e.g. WhisperX output)
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.words)
          ? parsed.words
          : [];
      if (list.length > 0 && typeof list[0] === 'object' && list[0] !== null) {
        const result: ParsedToken[] = [];
        for (const item of list) {
          const text = String(item.word ?? item.text ?? '').trim();
          if (!text) continue;
          const start =
            typeof item.startMs === 'number'
              ? item.startMs
              : typeof item.start === 'number'
                ? Math.round(item.start * 1000)
                : undefined;
          const end =
            typeof item.endMs === 'number'
              ? item.endMs
              : typeof item.end === 'number'
                ? Math.round(item.end * 1000)
                : undefined;
          result.push({
            word: text,
            speaker: String(item.speaker ?? defaultSpeaker).trim() || defaultSpeaker,
            hintStartMs: start,
            hintEndMs: end,
          });
        }
        if (result.length > 0) return result;
      }
    } catch {
      // Fall through to text/SRT parsing
    }
  }

  const lines = trimmed
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim());

  const tokens: ParsedToken[] = [];
  let activeSpeaker = defaultSpeaker;
  let currentCueStart: number | undefined;
  let currentCueEnd: number | undefined;

  const isCueHeader = (line: string) =>
    /^(\d{1,2}:)?\d{2}:\d{2}[.,]\d{1,3}\s*-->\s*(\d{1,2}:)?\d{2}:\d{2}[.,]\d{1,3}/.test(
      line
    );

  // Collect cue chunks when SRT/VTT timecodes are present
  const cueBuffer: Array<{ text: string; startMs?: number; endMs?: number }> = [];
  let pendingText: string[] = [];

  const flushCue = () => {
    if (pendingText.length > 0) {
      cueBuffer.push({
        text: pendingText.join(' '),
        startMs: currentCueStart,
        endMs: currentCueEnd,
      });
      pendingText = [];
    }
  };

  for (const line of lines) {
    if (!line || line === 'WEBVTT') {
      flushCue();
      continue;
    }
    if (/^\d+$/.test(line)) {
      continue;
    }
    if (isCueHeader(line)) {
      flushCue();
      const [startPart, endPart] = line.split('-->');
      currentCueStart = parseTimecodeToMs(startPart);
      currentCueEnd = parseTimecodeToMs(endPart.trim().split(/\s+/)[0]);
      continue;
    }
    if (currentCueStart === undefined) {
      // Plain text / dialogue: flush each line individually to preserve speaker tags
      cueBuffer.push({ text: line });
    } else {
      pendingText.push(line);
    }
  }
  flushCue();

  const processTextLine = (
    text: string,
    cueStart?: number,
    cueEnd?: number
  ) => {
    const colonMatch = text.match(/^([\u0600-\u06FFa-zA-Z0-9_\s]{2,18})\s*[:：]\s*(.+)$/);
    let body = text;
    if (colonMatch) {
      activeSpeaker = colonMatch[1].trim();
      body = colonMatch[2].trim();
    }

    const words = body.split(/\s+/).filter(Boolean);
    if (words.length === 0) return;

    const hasCueBounds =
      typeof cueStart === 'number' &&
      typeof cueEnd === 'number' &&
      cueEnd > cueStart;

    if (!hasCueBounds) {
      for (const w of words) {
        tokens.push({ word: w, speaker: activeSpeaker });
      }
      return;
    }

    const totalWeight = words.reduce((acc, w) => acc + estimateWordWeight(w), 0);
    let cursor = cueStart!;
    const span = cueEnd! - cueStart!;
    words.forEach((w, idx) => {
      const weight = estimateWordWeight(w);
      const dur =
        idx === words.length - 1
          ? cueEnd! - cursor
          : Math.max(80, Math.round((weight / totalWeight) * span));
      const endMs = Math.min(cueEnd!, cursor + dur);
      tokens.push({
        word: w,
        speaker: activeSpeaker,
        hintStartMs: cursor,
        hintEndMs: Math.max(cursor + 40, endMs),
      });
      cursor = Math.max(cursor + 40, endMs);
    });
  };

  for (const cue of cueBuffer) {
    processTextLine(cue.text.trim(), cue.startMs, cue.endMs);
  }

  return tokens;
}

function estimateWordWeight(word: string): number {
  const clean = stripArabicDiacritics(word).replace(/[.,!؟،…:;()"'«»\-]/g, '');
  const charWeight = Math.max(1.8, Math.pow(clean.length, 0.85));
  let pauseExtra = 0;
  if (/[.!؟…]/.test(word)) pauseExtra = 1.6;
  else if (/[،,؛;]/.test(word)) pauseExtra = 0.85;
  return charWeight + pauseExtra;
}

function isEmphasisWord(word: string): boolean {
  const clean = word.replace(/[.,!؟،…:;()"'«»]/g, '');
  return (
    /[!؟]/.test(word) ||
    /\d/.test(word) ||
    [
      'مليون',
      'دولار',
      'مشتعل',
      'صوتية',
      'وداعاً',
      'القروب',
      'الشارع',
      'البنكية',
      'يضحك',
      'مفاجأة',
      'فجأة',
      'مستحيل',
      'كارثة',
      'مباشر',
      'الأبد',
      'الراشد',
      'فيصل',
      'نورة',
    ].some((k) => clean.includes(k))
  );
}

/**
 * Generates realistic RMS energy envelope when no raw audio buffer is loaded yet.
 */
export function buildSyntheticEnvelope(
  durationMs: number,
  wordCount: number,
  bins = 96
): number[] {
  const out: number[] = [];
  const safeWords = Math.max(4, wordCount);
  for (let i = 0; i < bins; i++) {
    const t = i / bins;
    const wave =
      Math.abs(Math.sin(t * safeWords * Math.PI * 0.9)) * 0.55 +
      Math.abs(Math.sin(t * 37.3 + durationMs * 0.001)) * 0.35 +
      0.1;
    // Slight breathing pause every quarter
    const pauseMask = Math.sin(t * Math.PI * 4) > -0.82 ? 1 : 0.25;
    out.push(Number(Math.min(1, wave * pauseMask).toFixed(3)));
  }
  return out;
}

/**
 * Sub-second forced word-level aligner.
 * Uses audio duration, RMS speech energy envelope (silence/burst detection),
 * and Arabic syllable length + punctuation pauses to compute millisecond-exact word timings.
 */
export function alignWordsToAudio(
  rawTranscript: string,
  durationMs: number,
  envelope: number[] = [],
  defaultSpeaker = 'الراوي'
): WordTimestamp[] {
  const tokens = parseTranscriptInput(rawTranscript, defaultSpeaker);
  if (tokens.length === 0) return [];

  const safeDuration = Math.max(1000, Math.round(durationMs));

  // If every token already carries reliable explicit timestamps (SRT/VTT/WhisperX JSON)
  const hasExplicitBounds = tokens.every(
    (t) =>
      typeof t.hintStartMs === 'number' &&
      typeof t.hintEndMs === 'number' &&
      t.hintEndMs > t.hintStartMs
  );

  if (hasExplicitBounds) {
    let prevEnd = 0;
    return tokens.map((t, idx) => {
      const startMs = Math.max(prevEnd, Math.round(t.hintStartMs!));
      const endMs = Math.max(startMs + 45, Math.round(t.hintEndMs!));
      prevEnd = endMs;
      return {
        id: `w-${idx + 1}`,
        word: t.word,
        speaker: t.speaker,
        startMs,
        endMs,
        emphasis: isEmphasisWord(t.word),
        confidence: 0.98,
      };
    });
  }

  // Otherwise map word syllable weights onto actual cumulative speech energy (sub-second alignment)
  const leadInMs = Math.min(180, Math.round(safeDuration * 0.02));
  const tailOutMs = Math.min(220, Math.round(safeDuration * 0.025));
  const usableSpan = Math.max(600, safeDuration - leadInMs - tailOutMs);

  const wordWeights = tokens.map((t) => estimateWordWeight(t.word));
  const totalWordWeight = wordWeights.reduce((a, b) => a + b, 0);

  const bins = envelope.length >= 12 ? envelope : [];
  const cumulativeEnergy: number[] = [];
  let totalEnergy = 0;

  if (bins.length > 0) {
    for (let i = 0; i < bins.length; i++) {
      // Floor silence slightly so words still progress gracefully during short breaths
      const energy = Math.max(0.18, Math.pow(Math.max(0, bins[i]), 0.7));
      totalEnergy += energy;
      cumulativeEnergy.push(totalEnergy);
    }
  }

  const mapProgressToMs = (progress: number): number => {
    const clamped = Math.max(0, Math.min(1, progress));
    if (bins.length === 0 || totalEnergy <= 0) {
      return leadInMs + Math.round(clamped * usableSpan);
    }
    const targetEnergy = clamped * totalEnergy;
    const idx = cumulativeEnergy.findIndex((c) => c >= targetEnergy);
    if (idx === -1) return leadInMs + usableSpan;
    const prevE = idx === 0 ? 0 : cumulativeEnergy[idx - 1];
    const segE = Math.max(0.0001, cumulativeEnergy[idx] - prevE);
    const localFrac = (targetEnergy - prevE) / segE;
    const normPos = (idx + localFrac) / bins.length;
    return leadInMs + Math.round(normPos * usableSpan);
  };

  const result: WordTimestamp[] = [];
  let accWeight = 0;
  let prevEnd = leadInMs;

  tokens.forEach((t, idx) => {
    const startProgress = accWeight / totalWordWeight;
    accWeight += wordWeights[idx];
    const endProgress = accWeight / totalWordWeight;

    const rawStart = mapProgressToMs(startProgress);
    const rawEnd = mapProgressToMs(endProgress);

    const startMs = Math.max(prevEnd, rawStart);
    const isLast = idx === tokens.length - 1;
    // Leave tiny natural gap after punctuation
    const pauseGap = /[.!؟…]/.test(t.word)
      ? 60
      : /[،,]/.test(t.word)
        ? 30
        : 0;
    const endMs = isLast
      ? safeDuration - Math.min(120, Math.round(safeDuration * 0.015))
      : Math.max(startMs + 55, Math.min(safeDuration - 40, rawEnd - pauseGap));

    const safeEnd = Math.max(startMs + 45, endMs);
    prevEnd = safeEnd;

    result.push({
      id: `w-${idx + 1}`,
      word: t.word,
      speaker: t.speaker,
      startMs,
      endMs: safeEnd,
      emphasis: isEmphasisWord(t.word),
      confidence: bins.length > 0 ? 0.94 : 0.86,
    });
  });

  return result;
}

/**
 * Finds the active word index at exact playback millisecond `timeMs`.
 */
export function findActiveWordIndex(
  words: WordTimestamp[],
  timeMs: number
): number {
  if (words.length === 0) return -1;
  for (let i = 0; i < words.length; i++) {
    if (timeMs >= words[i].startMs && timeMs < words[i].endMs) {
      return i;
    }
  }
  // During micro-gap between two words, keep the immediately preceding word highlighted if close (<180ms)
  for (let i = words.length - 1; i >= 0; i--) {
    if (timeMs >= words[i].endMs) {
      if (timeMs - words[i].endMs < 180) return i;
      break;
    }
  }
  return timeMs < words[0].startMs ? 0 : words.length - 1;
}

/**
 * Finds the active shot/scene at exact playback millisecond `timeMs`.
 */
export function findActiveSceneAtTime(
  scenes: ShotScene[],
  timeMs: number
): ShotScene | null {
  if (scenes.length === 0) return null;
  for (const s of scenes) {
    if (timeMs >= s.startMs && timeMs < s.endMs) return s;
  }
  return timeMs < scenes[0].startMs ? scenes[0] : scenes[scenes.length - 1];
}

const DEFAULT_CHAT_MSGS: ChatMessageMock[] = [
  {
    id: 'm1',
    sender: 'خالد',
    initial: 'خ',
    color: '#0f766e',
    text: 'شفتوا الإشعار؟ مليون دولار!',
    timeLabel: '9:16',
  },
  {
    id: 'm2',
    sender: 'ريم',
    initial: 'ر',
    color: '#0284c7',
    text: 'حقيقي؟ أكدت الاستلام!',
    timeLabel: '9:16',
  },
  {
    id: 'm3',
    sender: 'سعد',
    initial: 'س',
    color: '#e11d48',
    isVoice: true,
    voiceDuration: '0:09',
    timeLabel: '9:16',
  },
  {
    id: 'm4',
    sender: 'النظام',
    initial: '',
    color: '#fef3c7',
    systemLeave: true,
    text: 'غادر خالد المجموعة',
    timeLabel: '',
  },
  {
    id: 'm5',
    sender: 'منى',
    initial: 'م',
    color: '#9333ea',
    text: 'لا أحد يتصل علي بعد اليوم، أنا مليونيرة!',
    timeLabel: '9:16',
  },
  {
    id: 'm6',
    sender: 'ماجد',
    initial: 'م',
    color: '#d97706',
    isVoice: true,
    voiceDuration: '0:21',
    timeLabel: '9:16',
  },
  {
    id: 'm7',
    sender: 'النظام',
    initial: '',
    color: '#fef3c7',
    systemLeave: true,
    text: 'غادرت ريم المجموعة',
    timeLabel: '',
  },
  {
    id: 'm8',
    sender: 'هند',
    initial: 'ه',
    color: '#2563eb',
    text: 'وداعاً للدوام للأبد!',
    timeLabel: '9:16',
  },
];

function guessTemplateFromText(
  text: string,
  idx: number
): SceneTemplate {
  if (/قروب|واتساب|رسالة|صوتية|غادر|إشعار/.test(text)) return 'whatsapp_scroll';
  if (/سناب|ستوري|جوالين|شاشتين|يصورون/.test(text)) return 'split_phones';
  if (/مليون|بنك|رصيد|حساب|دولار|ريال|وداعاً/.test(text)) return 'bank_popup';
  if (/مدير|أبو راشد|سيارة|يضحك|السيارة/.test(text)) return 'boss_car';
  if (/الشركة|الشارع|الباب|الموظفين|مجموعة|الراشد/.test(text)) return 'office_exterior';
  if (/بيت|غرفة|نورة|والله|صحى|فيصل/.test(text)) return 'bedroom_dialogue';

  const cycle: SceneTemplate[] = [
    'bedroom_dialogue',
    'whatsapp_scroll',
    'split_phones',
    'bank_popup',
    'office_exterior',
    'boss_car',
  ];
  return cycle[idx % cycle.length];
}

/**
 * Deterministically maps word-level timestamps & optional beats into fast,
 * reference-style animated shots (every ~1.5s - 3.2s) synced to word boundaries.
 */
export function buildDeterministicStoryboard(
  words: WordTimestamp[],
  beats: ScriptBeat[] = [],
  totalDurationMs = 10000
): ShotScene[] {
  if (words.length === 0) return [];
  const safeTotal = Math.max(totalDurationMs, words[words.length - 1].endMs);

  // Target ~5-6 shots per 10 seconds to match the reference clip's kinetic pacing
  const targetShotCount = Math.max(
    2,
    Math.min(18, Math.round(safeTotal / 2000))
  );
  const wordsPerShot = Math.max(3, Math.ceil(words.length / targetShotCount));

  const scenes: ShotScene[] = [];
  for (let i = 0; i < words.length; i += wordsPerShot) {
    const chunk = words.slice(i, i + wordsPerShot);
    if (chunk.length === 0) continue;
    const shotIdx = scenes.length;
    const startMs = shotIdx === 0 ? 0 : chunk[0].startMs;
    const nextFirst = words[i + wordsPerShot];
    const endMs = nextFirst ? nextFirst.startMs : safeTotal;
    const text = chunk.map((w) => w.word).join(' ');
    const matchedBeat = beats[shotIdx];
    const template = matchedBeat?.suggestedTemplate ?? guessTemplateFromText(text, shotIdx);
    const speaker = chunk[0].speaker || matchedBeat?.speaker || 'الراوي';

    scenes.push({
      id: `scene-${shotIdx + 1}`,
      title: `مشهد ${shotIdx + 1}: ${templateLabelArabic(template)}`,
      template,
      startMs,
      endMs: Math.max(startMs + 400, endMs),
      speaker,
      cameraMotion:
        template === 'whatsapp_scroll'
          ? 'zoom_in'
          : template === 'boss_car'
            ? 'pan_left'
            : template === 'bank_popup'
              ? 'shake_pop'
              : shotIdx % 2 === 0
                ? 'zoom_in'
                : 'zoom_out',
      captionSummary: text.slice(0, 64),
      buildingName: 'مجموعة الراشد',
      highlightAmount: '$1,000,000.00',
      chatUnreadStart: 27 + shotIdx * 3,
      chatUnreadEnd: 47,
      chatMessages: DEFAULT_CHAT_MSGS,
      characterMood:
        template === 'boss_car'
          ? 'laughing'
          : template === 'bank_popup'
            ? 'happy'
            : template === 'bedroom_dialogue'
              ? 'shocked'
              : 'neutral',
    });
  }

  return scenes;
}

export function templateLabelArabic(template: SceneTemplate): string {
  switch (template) {
    case 'bedroom_dialogue':
      return 'حوار الغرفة';
    case 'whatsapp_scroll':
      return 'قروب الواتساب';
    case 'split_phones':
      return 'شاشة مزدوجة';
    case 'bank_popup':
      return 'إشعار البنك';
    case 'office_exterior':
      return 'أمام الشركة';
    case 'boss_car':
      return 'سيارة المدير';
  }
}

/**
 * Generates a runnable one-click install & launch script for local laptop use,
 * including local device tool detection and a native desktop app shortcut with icon.
 */
export function generateDesktopInstallerScript(
  os: 'windows' | 'unix',
  enabledTools: string[]
): string {
  if (os === 'windows') {
    return [
      '@echo off',
      'title Law Studio - Auto Installer & Desktop App',
      'echo ===============================================',
      'echo   Law Studio - Device Setup & Tool Detection',
      'echo ===============================================',
      'echo Selected tools: ' + enabledTools.join(', '),
      'where node >nul 2>nul || (echo Please install Node.js 20+ from nodejs.org && pause && exit /b 1)',
      'echo [1/4] Checking linked tools on this device...',
      'where git >nul 2>nul && echo   [OK] Git detected || echo   [!] Git not found (needed for GitHub smart updates)',
      'where ffmpeg >nul 2>nul && echo   [OK] FFmpeg detected || echo   [!] Tip: winget install Gyan.FFmpeg',
      'where python >nul 2>nul && echo   [OK] Python detected || echo   [!] Optional for WhisperX / Manim',
      'echo [2/4] Installing Node dependencies...',
      'call npm install',
      'echo [3/4] Creating Desktop App Icon Shortcut...',
      'powershell -NoProfile -Command "$s=(New-Object -COM WScript.Shell).CreateShortcut([Environment]::GetFolderPath(\'Desktop\') + \'\\Law Studio.lnk\'); $s.TargetPath=\'cmd.exe\'; $s.Arguments=\'/c cd /d \"\"%CD%\"\" && npm run dev\'; $s.WorkingDirectory=\'%CD%\'; $s.Description=\'Law Studio\'; $s.Save()"',
      'echo [4/4] Launching Law Studio as standalone app window...',
      'start "" "http://localhost:3000"',
      'call npm run dev',
      'pause',
    ].join('\r\n');
  }

  return [
    '#!/usr/bin/env bash',
    'set -e',
    'echo "==============================================="',
    'echo "  Law Studio - Device Setup & Desktop App"',
    'echo "==============================================="',
    `echo "Selected tools: ${enabledTools.join(', ')}"`,
    'command -v node >/dev/null 2>&1 || { echo "Please install Node.js 20+ first."; exit 1; }',
    'echo "[1/4] Checking linked tools on this device..."',
    'command -v git >/dev/null 2>&1 && echo "  [OK] Git detected" || echo "  [!] Git not found (needed for GitHub smart updates)"',
    'command -v ffmpeg >/dev/null 2>&1 && echo "  [OK] FFmpeg detected" || echo "  [!] Tip: brew install ffmpeg / apt install ffmpeg"',
    'command -v python3 >/dev/null 2>&1 && echo "  [OK] Python 3 detected" || echo "  [!] Optional for WhisperX / Manim"',
    'echo "[2/4] Installing Node dependencies..."',
    'npm install',
    'echo "[3/4] Creating Desktop App Icon Launcher..."',
    'if [ -d "$HOME/Desktop" ]; then',
    '  LAUNCHER="$HOME/Desktop/LawStudio.desktop"',
    '  printf "[Desktop Entry]\\nType=Application\\nName=Law Studio\\nExec=bash -c \'cd \\"%s\\" && npm run dev\'\\nIcon=%s/public/pwa-192x192.png\\nTerminal=false\\n" "$(pwd)" "$(pwd)" > "$LAUNCHER" || true',
    '  chmod +x "$LAUNCHER" 2>/dev/null || true',
    'fi',
    'echo "[4/4] Launching Law Studio on http://localhost:3000 ..."',
    '(sleep 2 && (open http://localhost:3000 2>/dev/null || xdg-open http://localhost:3000 2>/dev/null || true)) &',
    'npm run dev',
  ].join('\n');
}

export interface ParsedGitHubRepo {
  owner: string;
  repo: string;
  branch?: string;
}

/**
 * Parses a GitHub URL or shorthand ("owner/repo") into validated owner, repo, and optional branch.
 */
export function parseGitHubRepoInput(raw: string): ParsedGitHubRepo | null {
  const input = raw.trim();
  if (!input) return null;

  // Accept shorthand owner/repo
  const shortMatch = input.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/);
  if (shortMatch) {
    return { owner: shortMatch[1], repo: shortMatch[2] };
  }

  // Accept full GitHub URL (with optional /tree/branch)
  try {
    const normalized = input.startsWith('http') ? input : `https://${input}`;
    const url = new URL(normalized);
    if (!/(^|\.)github\.com$/i.test(url.hostname)) return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, '');
    if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) {
      return null;
    }
    const branch = parts[2] === 'tree' && parts[3] ? parts[3] : undefined;
    return { owner, repo, branch };
  } catch {
    return null;
  }
}

export interface SmartDeltaResult {
  added: Array<{ path: string; status: 'added'; remoteSha: string }>;
  modified: Array<{ path: string; status: 'modified'; localSha: string; remoteSha: string }>;
  deleted: Array<{ path: string; status: 'deleted'; localSha: string }>;
  unchangedCount: number;
  needsDependencyInstall: boolean;
}

const IGNORED_DELTA_PREFIXES = [
  'node_modules/',
  '.git/',
  'dist/',
  'dev-dist/',
  '.playwright-cli/',
  '.aistudio/',
  'public/assets/aistudio/',
];

const IGNORED_DELTA_FILES = new Set([
  '.env',
  '.env.local',
  'package-lock.json',
]);

export function shouldIgnoreDeltaPath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/').replace(/^\.?\//, '');
  if (!normalized) return true;
  if (IGNORED_DELTA_FILES.has(normalized)) return true;
  return IGNORED_DELTA_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

/**
 * Compares local and remote file SHA maps to produce a minimal incremental delta update plan.
 * Unchanged files are skipped entirely; npm install is flagged ONLY if package.json changed.
 */
export function computeSmartDelta(
  localMap: Record<string, string>,
  remoteMap: Record<string, string>
): SmartDeltaResult {
  const added: SmartDeltaResult['added'] = [];
  const modified: SmartDeltaResult['modified'] = [];
  const deleted: SmartDeltaResult['deleted'] = [];
  let unchangedCount = 0;

  for (const [filePath, remoteSha] of Object.entries(remoteMap)) {
    if (shouldIgnoreDeltaPath(filePath)) continue;
    const localSha = localMap[filePath];
    if (!localSha) {
      added.push({ path: filePath, status: 'added', remoteSha });
    } else if (localSha !== remoteSha) {
      modified.push({ path: filePath, status: 'modified', localSha, remoteSha });
    } else {
      unchangedCount++;
    }
  }

  for (const [filePath, localSha] of Object.entries(localMap)) {
    if (shouldIgnoreDeltaPath(filePath)) continue;
    if (!(filePath in remoteMap)) {
      deleted.push({ path: filePath, status: 'deleted', localSha });
    }
  }

  added.sort((a, b) => a.path.localeCompare(b.path));
  modified.sort((a, b) => a.path.localeCompare(b.path));
  deleted.sort((a, b) => a.path.localeCompare(b.path));

  const needsDependencyInstall =
    added.some((f) => f.path === 'package.json') ||
    modified.some((f) => f.path === 'package.json');

  return {
    added,
    modified,
    deleted,
    unchangedCount,
    needsDependencyInstall,
  };
}

/**
 * Generates an incremental GitHub delta updater script that updates ONLY added/modified
 * files and removes deleted files instead of performing a full reinstall.
 */
export function generateSmartUpdateScript(
  os: 'windows' | 'unix',
  repoFullName: string,
  branch: string,
  delta: {
    added: Array<{ path: string }>;
    modified: Array<{ path: string }>;
    deleted: Array<{ path: string }>;
    needsDependencyInstall: boolean;
  },
  applyDeletes = true
): string {
  const filesToPull = [...delta.added, ...delta.modified].map((f) => f.path);
  const filesToRemove = applyDeletes ? delta.deleted.map((f) => f.path) : [];
  const rawBase = `https://raw.githubusercontent.com/${repoFullName}/${branch}`;

  if (os === 'windows') {
    const lines = [
      '@echo off',
      'title Law Studio - Smart Delta Updater',
      'echo ===============================================',
      `echo   Smart Update from ${repoFullName} (${branch})`,
      'echo ===============================================',
      `echo Added/Modified files to sync: ${filesToPull.length}`,
      `echo Deleted files to clean up: ${filesToRemove.length}`,
      '',
    ];
    for (const fp of filesToPull) {
      const winPath = fp.replace(/\//g, '\\');
      lines.push(
        `powershell -NoProfile -Command "$p='${winPath}'; $d=Split-Path $p -Parent; if ($d -and !(Test-Path $d)) { New-Item -ItemType Directory -Force -Path $d | Out-Null }; Invoke-WebRequest -Uri '${rawBase}/${fp}' -OutFile $p"`
      );
      lines.push(`echo   [UPDATED] ${fp}`);
    }
    for (const fp of filesToRemove) {
      const winPath = fp.replace(/\//g, '\\');
      lines.push(`if exist "${winPath}" (del /q "${winPath}" && echo   [DELETED] ${fp})`);
    }
    if (delta.needsDependencyInstall) {
      lines.push('echo [DEPS] package.json changed -> running npm install...');
      lines.push('call npm install');
      lines.push('if errorlevel 1 (');
      lines.push('  echo [ERROR] npm install failed. Please check the error above.');
      lines.push('  pause');
      lines.push('  exit /b 1');
      lines.push(')');
    } else {
      lines.push('echo [SKIP] package.json unchanged -> skipping full npm install.');
    }
    lines.push('echo Smart delta update completed!');
    lines.push('pause');
    return lines.join('\r\n');
  }

  const lines = [
    '#!/usr/bin/env bash',
    'set -e',
    'echo "==============================================="',
    `echo "  Smart Update from ${repoFullName} (${branch})"`,
    'echo "==============================================="',
    `echo "Added/Modified files to sync: ${filesToPull.length}"`,
    `echo "Deleted files to clean up: ${filesToRemove.length}"`,
    '',
  ];
  for (const fp of filesToPull) {
    const safeFp = fp.replace(/'/g, "'\\''");
    lines.push(`mkdir -p "$(dirname '${safeFp}')"`);
    lines.push(`curl -fsSL '${rawBase}/${safeFp}' -o '${safeFp}'`);
    lines.push(`echo "  [UPDATED] ${safeFp}"`);
  }
  for (const fp of filesToRemove) {
    const safeFp = fp.replace(/'/g, "'\\''");
    lines.push(`if [ -f '${safeFp}' ]; then rm -f '${safeFp}' && echo "  [DELETED] ${safeFp}"; fi`);
  }
  if (delta.needsDependencyInstall) {
    lines.push('echo "[DEPS] package.json changed -> running npm install..."');
    lines.push('npm install');
  } else {
    lines.push('echo "[SKIP] package.json unchanged -> skipping full npm install."');
  }
  lines.push('echo "Smart delta update completed!"');
  return lines.join('\n');
}

/**
 * Returns the automatic model fallback chain ordered from strongest free model to lighter fallback.
 * Users never have to pick a model manually.
 */
export function getAutoFallbackModels(
  providerMode: 'google_ai_studio' | 'freellm_router',
  routingPolicy: 'best_free_auto' | 'balanced_auto'
): string[] {
  if (providerMode === 'freellm_router') {
    return routingPolicy === 'balanced_auto'
      ? ['openai/gpt-4o-mini', 'meta-llama/llama-3.3-70b-instruct:free', 'google/gemma-3-27b-it:free']
      : ['deepseek/deepseek-chat-v3-0324:free', 'meta-llama/llama-3.3-70b-instruct:free', 'google/gemma-3-27b-it:free'];
  }
  return routingPolicy === 'balanced_auto'
    ? ['gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-helium']
    : ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'];
}

/**
 * Validates and normalizes an OpenAI-compatible base URL for server-side testing/routing.
 * Blocks non-HTTP(S) schemes, loopback, private LAN ranges, and cloud metadata endpoints.
 */
export function validateSafeOpenAIBaseUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'أدخل رابط OpenAI Base URL أولاً.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'صيغة الرابط غير صالحة. مثال: https://openrouter.ai/api/v1' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'يُسمح فقط بروابط http أو https.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'يُمنع تضمين بيانات دخول داخل الرابط.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return { ok: false, error: 'غير مسموح بعناوين محلية أو داخلية (localhost / .local).' };
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    const isPrivate =
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168);
    if (isPrivate) {
      return { ok: false, error: 'غير مسموح بعناوين IP خاصة أو داخلية.' };
    }
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return { ok: true, url: `${parsed.origin}${cleanPath}` };
}

/**
 * Strict 4-state classifier for device/tool probes — never fakes connected status.
 */
export function classifyToolProbeState(input: {
  tested: boolean;
  installed: boolean;
  linked: boolean;
  hasError?: boolean;
}): 'untested' | 'connected' | 'link_error' | 'missing' {
  if (!input.tested) return 'untested';
  if (!input.installed) return 'missing';
  if (input.hasError || !input.linked) return 'link_error';
  return 'connected';
}

/**
 * Validates a Git branch name to block traversal or unexpected control characters.
 */
export function isSafeGitBranchName(raw: string): boolean {
  const branch = raw.trim();
  if (!branch || branch.length > 120) return false;
  if (branch.includes('..') || branch.startsWith('/') || branch.endsWith('/') || branch.endsWith('.lock')) {
    return false;
  }
  return /^[A-Za-z0-9._\-/]+$/.test(branch);
}

/**
 * Verifies a relative path returned by a remote repository is strictly safe to write/delete
 * inside the app workspace (no absolute paths, no drive letters, no `..`, no protected files).
 */
export function isSafeRelativeUpdatePath(rawPath: string): boolean {
  if (!rawPath || typeof rawPath !== 'string') return false;
  if (rawPath.includes('\0') || rawPath.includes('\r') || rawPath.includes('\n')) return false;
  const normalized = rawPath.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) return false;
  const segments = normalized.split('/');
  if (segments.some((seg) => !seg || seg === '.' || seg === '..')) return false;
  const baseName = segments[segments.length - 1];
  if (/^\.env(\.|$)/i.test(baseName) && baseName.toLowerCase() !== '.env.example') {
    return false;
  }
  return !shouldIgnoreDeltaPath(normalized);
}


