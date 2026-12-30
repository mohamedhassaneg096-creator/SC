import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { execFileSync, spawn } from 'child_process';
import { GoogleGenAI } from '@google/genai';
import { fileURLToPath } from 'url';
import {
  classifyToolProbeState,
  computeSmartDelta,
  getAutoFallbackModels,
  isSafeGitBranchName,
  isSafeRelativeUpdatePath,
  parseGitHubRepoInput,
  selectAutoModel,
  shouldIgnoreDeltaPath,
  validateSafeOpenAIBaseUrl,
} from './src/utils/studioLogic';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);
const SERVER_BOOT_ID = crypto.randomUUID();
let currentServer: ReturnType<typeof app.listen> | null = null;
let updateInProgress = false;
let restartScheduled = false;

app.use(express.json({ limit: '30mb' }));

// Shared server-side Gemini clients (NEVER exposed to browser)
const apiKey = process.env.GEMINI_API_KEY || '';
const ai = new GoogleGenAI({
  apiKey,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for transcription & TTS models
const audioAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function probeBinary(cmd: string, args: string[]): { ok: boolean; version?: string } {
  try {
    const out = execFileSync(cmd, args, { encoding: 'utf8', timeout: 3000 });
    return { ok: true, version: out.split('\n')[0]?.trim() };
  } catch {
    return { ok: false };
  }
}

function getAiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/.test(raw) || !process.env.GEMINI_API_KEY) {
    return {
      status: 400,
      message: 'مفتاح الاتصال بالذكاء الاصطناعي غير مُفعّل أو يحتاج تحديثاً من إعدادات Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/.test(raw)) {
    return {
      status: 429,
      message: 'تم تجاوز الحد المجاني المؤقت للطلبات. يرجى المحاولة بعد قليل أو الترقية في إعدادات Secrets.',
    };
  }
  return {
    status: 500,
    message: `تعذر إتمام الطلب من المحرك الذكي: ${raw.slice(0, 180)}`,
  };
}

function computeGitBlobSha(buffer: Buffer): string {
  const header = Buffer.from(`blob ${buffer.length}\0`, 'utf8');
  return crypto.createHash('sha1').update(header).update(buffer).digest('hex');
}

function collectLocalFileHashes(rootDir: string): Record<string, string> {
  const map: Record<string, string> = {};
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const absPath = path.join(dir, entry.name);
      const relPath = path.relative(rootDir, absPath).replace(/\\/g, '/');
      if (shouldIgnoreDeltaPath(entry.isDirectory() ? `${relPath}/` : relPath)) {
        continue;
      }
      if (entry.isDirectory()) {
        walk(absPath);
      } else if (entry.isFile()) {
        try {
          const stat = fs.statSync(absPath);
          // Skip unusually large binary files (> 10MB) during smart delta scan
          if (stat.size <= 10 * 1024 * 1024) {
            map[relPath] = computeGitBlobSha(fs.readFileSync(absPath));
          }
        } catch {
          // Ignore unreadable files
        }
      }
    }
  };
  walk(rootDir);
  return map;
}

function readWorkspacePackageDeps(): Set<string> {
  try {
    const pkgPath = path.resolve(__dirname, 'package.json');
    const raw = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return new Set([
      ...Object.keys(raw.dependencies || {}),
      ...Object.keys(raw.devDependencies || {}),
    ]);
  } catch {
    return new Set();
  }
}

function checkNodeModuleInstalled(pkgName: string): { exists: boolean; version?: string; loadError?: string } {
  const pkgJsonPath = path.resolve(__dirname, 'node_modules', pkgName, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) {
    return { exists: false };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    return { exists: true, version: parsed.version ? `v${parsed.version}` : 'مثبّت' };
  } catch (err) {
    return {
      exists: true,
      loadError: err instanceof Error ? err.message : 'تعذر قراءة بيانات الحزمة',
    };
  }
}

function probePythonModule(moduleName: string): { available: boolean; error?: boolean; detail?: string } {
  try {
    const out = execFileSync(
      'python3',
      ['-c', `import ${moduleName}; print(getattr(${moduleName}, '__version__', 'installed'))`],
      { encoding: 'utf8', timeout: 3500, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    return { available: true, detail: out.trim().split('\n')[0] || 'جاهز' };
  } catch (err) {
    const stderr = (err as { stderr?: string }).stderr || '';
    if (/ModuleNotFoundError|No module named/.test(stderr)) {
      return { available: false };
    }
    return { available: true, error: true, detail: 'مثبّتة لكن تعذر الاستيراد' };
  }
}

function runDetailedDeviceToolProbes() {
  const declaredDeps = readWorkspacePackageDeps();

  const makeBinaryProbe = (
    id: string,
    name: string,
    category: 'system' | 'engine' | 'motion' | 'audio' | 'export',
    cmd: string,
    args: string[],
    installHint: string,
    dependsOn?: boolean
  ) => {
    const res = probeBinary(cmd, args);
    const linked = res.ok && dependsOn !== false;
    const state = classifyToolProbeState({
      tested: true,
      installed: res.ok,
      linked,
      hasError: res.ok && dependsOn === false,
    });
    return {
      id,
      name,
      category,
      state,
      installed: res.ok,
      linked,
      version: res.version,
      installHint,
      detailArabic: !res.ok
        ? `غير مثبّتة على الجهاز (${cmd})`
        : dependsOn === false
          ? 'الأداة موجودة لكن ينقصها FFmpeg لإتمام الربط'
          : 'موجودة على الجهاز ومربوطة وجاهزة',
    };
  };

  const makePackageProbe = (
    id: string,
    name: string,
    category: 'engine' | 'motion',
    pkgNames: string[],
    binaryFallback: string | null,
    installHint: string
  ) => {
    const matchedPkg = pkgNames.find((p) => checkNodeModuleInstalled(p).exists);
    const declaredPkg = pkgNames.find((p) => declaredDeps.has(p));
    const binCheck = binaryFallback ? probeBinary(binaryFallback, ['--version']) : { ok: false };

    if (matchedPkg) {
      const info = checkNodeModuleInstalled(matchedPkg);
      const linked = !info.loadError;
      return {
        id,
        name,
        category,
        state: classifyToolProbeState({
          tested: true,
          installed: true,
          linked,
          hasError: Boolean(info.loadError),
        }),
        installed: true,
        linked,
        version: info.version,
        installHint,
        detailArabic: linked
          ? `مثبّتة في المشروع ومربوطة (${matchedPkg})`
          : `مثبّتة لكن بها خطأ تحميل: ${info.loadError}`,
      };
    }

    if (binCheck.ok) {
      return {
        id,
        name,
        category,
        state: 'connected' as const,
        installed: true,
        linked: true,
        version: binCheck.version,
        installHint,
        detailArabic: `مثبّتة كأداة نظام ومربوطة (${binaryFallback})`,
      };
    }

    if (declaredPkg) {
      return {
        id,
        name,
        category,
        state: 'link_error' as const,
        installed: true,
        linked: false,
        installHint,
        detailArabic: `مذكورة في package.json لكن غير مثبّتة داخل node_modules (${declaredPkg})`,
      };
    }

    return {
      id,
      name,
      category,
      state: 'missing' as const,
      installed: false,
      linked: false,
      installHint,
      detailArabic: 'غير مثبّتة في الجهاز أو المشروع حالياً',
    };
  };

  const makePythonOrBinProbe = (
    id: string,
    name: string,
    category: 'motion' | 'audio' | 'export',
    binCmd: string,
    pyMod: string,
    installHint: string,
    requiresFfmpeg = false
  ) => {
    const bin = probeBinary(binCmd, ['--version']);
    const py = bin.ok ? { available: false } : probePythonModule(pyMod);
    const installed = bin.ok || py.available;
    const hasLinkIssue = (py.available && Boolean(py.error)) || (installed && requiresFfmpeg && !ffmpeg.ok);
    const linked = installed && !hasLinkIssue;
    return {
      id,
      name,
      category,
      state: classifyToolProbeState({
        tested: true,
        installed,
        linked,
        hasError: hasLinkIssue,
      }),
      installed,
      linked,
      version: bin.version || py.detail,
      installHint,
      detailArabic: !installed
        ? 'غير موجودة على الجهاز (أداة خارجية غير مثبّتة)'
        : hasLinkIssue
          ? py.error
            ? 'مثبّتة لكن تعذر استيرادها من Python'
            : 'مثبّتة لكن تحتاج FFmpeg لإتمام الربط'
          : 'موجودة على الجهاز ومربوطة وجاهزة',
    };
  };

  const node = probeBinary('node', ['-v']);
  const npm = probeBinary('npm', ['-v']);
  const git = probeBinary('git', ['--version']);
  const ffmpeg = probeBinary('ffmpeg', ['-version']);
  const ffprobe = probeBinary('ffprobe', ['-version']);
  const python3 = probeBinary('python3', ['--version']);

  return [
    // System core binaries
    makeBinaryProbe('node', 'Node.js', 'system', 'node', ['-v'], 'https://nodejs.org'),
    makeBinaryProbe('npm', 'npm', 'system', 'npm', ['-v'], 'يثبّت مع Node.js'),
    makeBinaryProbe('git', 'Git', 'system', 'git', ['--version'], 'https://git-scm.com'),
    makeBinaryProbe('ffmpeg', 'FFmpeg', 'export', 'ffmpeg', ['-version'], 'winget install Gyan.FFmpeg'),
    makeBinaryProbe('ffprobe', 'FFprobe', 'export', 'ffprobe', ['-version'], 'يثبّت مع FFmpeg'),
    makeBinaryProbe('python3', 'Python 3', 'system', 'python3', ['--version'], 'https://python.org'),

    // Engine & motion packages (real workspace/system checks — NEVER fake green!)
    makePackageProbe('remotion', 'Remotion', 'engine', ['remotion', '@remotion/cli'], 'remotion', 'npm i remotion @remotion/cli'),
    makePackageProbe('hyperframes', 'HyperFrames', 'engine', ['hyperframes', '@hyperframes/core'], 'hyperframes', 'npm i hyperframes'),
    makePackageProbe('motion-canvas', 'Motion Canvas', 'engine', ['@motion-canvas/core', '@motion-canvas/2d'], null, 'npm i @motion-canvas/core @motion-canvas/2d'),
    makePackageProbe('openmontage', 'OpenMontage', 'engine', ['openmontage'], 'openmontage', 'npm i openmontage'),
    makePackageProbe('gsap', 'GSAP', 'motion', ['gsap'], null, 'npm i gsap'),
    makePackageProbe('motion', 'Motion / Anime.js', 'motion', ['motion', 'framer-motion', 'animejs'], null, 'npm i motion animejs'),
    makePackageProbe('roughjs', 'Rough.js', 'motion', ['roughjs'], null, 'npm i roughjs'),
    makePackageProbe('threejs', 'Three.js / Lottie', 'motion', ['three', 'lottie-web'], null, 'npm i three lottie-web'),

    // Python/media CLI tools
    makePythonOrBinProbe('manim', 'Manim', 'motion', 'manim', 'manim', 'pip install manim', true),
    makePythonOrBinProbe('whisperx', 'WhisperX', 'audio', 'whisperx', 'whisperx', 'pip install whisperx', true),
    makePythonOrBinProbe('vibevoice-asr', 'VibeVoice / ASR', 'audio', 'vibevoice', 'vibevoice', 'pip install vibevoice', false),
    makePythonOrBinProbe('auto-editor', 'Auto-Editor', 'audio', 'auto-editor', 'auto_editor', 'pip install auto-editor', true),
    makePythonOrBinProbe('yt-dlp', 'yt-dlp', 'export', 'yt-dlp', 'yt_dlp', 'pip install yt-dlp', false),
  ];
}

// Health & honest server config flags (never claims an untested key is verified!)
app.get('/api/health', (_req, res) => {
  const node = probeBinary('node', ['-v']);
  const npm = probeBinary('npm', ['-v']);
  const git = probeBinary('git', ['--version']);
  const ffmpeg = probeBinary('ffmpeg', ['-version']);
  const ffprobe = probeBinary('ffprobe', ['-version']);
  const python3 = probeBinary('python3', ['--version']);
  const auto = selectAutoModel('google_ai_studio', 'best_free_auto');

  const systemProbes = [
    { id: 'node', label: 'Node.js', command: 'node -v', available: node.ok, version: node.version },
    { id: 'npm', label: 'npm', command: 'npm -v', available: npm.ok, version: npm.version },
    { id: 'git', label: 'Git (التحديثات الذكية)', command: 'git --version', available: git.ok, version: git.version },
    { id: 'ffmpeg', label: 'FFmpeg (تصدير الفيديو)', command: 'ffmpeg -version', available: ffmpeg.ok, version: ffmpeg.version },
    { id: 'ffprobe', label: 'FFprobe (تحليل الوسائط)', command: 'ffprobe -version', available: ffprobe.ok, version: ffprobe.version },
    { id: 'python3', label: 'Python 3 (WhisperX / Manim)', command: 'python3 --version', available: python3.ok, version: python3.version },
  ];

  res.json({
    ok: true,
    aiReady: Boolean(process.env.GEMINI_API_KEY),
    geminiKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
    freellmKeyConfigured: Boolean(process.env.FREELLM_API_KEY),
    defaultFreellmBaseUrl: process.env.FREELLM_BASE_URL || '',
    providerMode: 'google_ai_studio',
    autoSelectedTextModel: auto.textModel,
    autoSelectedAudioModel: auto.transcribeModel,
    autoSelectedFastModel: auto.fastModel,
    routingPolicy: 'best_free_auto',
    ffmpegAvailable: ffmpeg.ok,
    ffprobeAvailable: ffprobe.ok,
    ffmpegVersion: ffmpeg.version,
    bootId: SERVER_BOOT_ID,
    systemProbes,
  });
});

// Real comprehensive device & workspace tool probe (never fakes green status)
app.post('/api/tools/probe', (_req, res) => {
  try {
    const probes = runDetailedDeviceToolProbes();
    const summary = {
      total: probes.length,
      connected: probes.filter((p) => p.state === 'connected').length,
      linkError: probes.filter((p) => p.state === 'link_error').length,
      missing: probes.filter((p) => p.state === 'missing').length,
    };
    res.json({ checkedAt: new Date().toISOString(), probes, summary });
  } catch (err) {
    res.status(500).json({
      error: `تعذر إتمام فحص الجهاز: ${err instanceof Error ? err.message : 'خطأ غير متوقع'}`,
    });
  }
});

// Helper: real Gemini text generation with strongest-free → weaker automatic fallback
async function runGeminiWithFallback(params: {
  routingPolicy: 'best_free_auto' | 'balanced_auto';
  systemInstruction: string;
  input: string;
  schema?: Record<string, unknown>;
}) {
  const chain = getAutoFallbackModels('google_ai_studio', params.routingPolicy);
  const errors: string[] = [];

  for (const model of chain) {
    try {
      const interaction = await ai.interactions.create({
        model,
        system_instruction: params.systemInstruction,
        input: params.input,
        ...(params.schema
          ? {
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: params.schema,
              },
            }
          : {}),
        store: false,
      });
      const text = interaction.output_text?.trim() || '';
      if (!text) {
        errors.push(`${model}: استجابة فارغة`);
        continue;
      }
      return { text, modelUsed: model, triedModels: chain };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${model}: ${msg.slice(0, 90)}`);
      // If key itself is invalid, stop immediately instead of retrying
      if (/API_KEY_INVALID|PERMISSION_DENIED|401/.test(msg)) {
        throw err;
      }
    }
  }
  throw new Error(`فشلت جميع النماذج التلقائية: ${errors.join(' | ')}`);
}

// Helper: real OpenAI-compatible router request (FreeLLM) with SSRF validation & safe secret isolation
async function runOpenAICompatibleWithFallback(params: {
  baseUrlRaw: string;
  routingPolicy: 'best_free_auto' | 'balanced_auto';
  systemInstruction: string;
  input: string;
}) {
  const freellmKey = process.env.FREELLM_API_KEY || '';
  if (!freellmKey) {
    throw new Error('مفتاح FREELLM_API_KEY غير مضاف في إعدادات المشروع (Secrets).');
  }
  const validated = validateSafeOpenAIBaseUrl(
    params.baseUrlRaw || process.env.FREELLM_BASE_URL || ''
  );
  if (!validated.ok) {
    throw new Error(validated.error);
  }

  const chain = getAutoFallbackModels('freellm_router', params.routingPolicy);
  const errors: string[] = [];

  for (const model of chain) {
    try {
      const resp = await fetch(`${validated.url}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${freellmKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: params.systemInstruction },
            { role: 'user', content: params.input },
          ],
          temperature: 0.7,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!resp.ok) {
        errors.push(`${model}: HTTP ${resp.status}`);
        if (resp.status === 401 || resp.status === 403) {
          throw new Error(`تم رفض مفتاح FreeLLM من المزوّد (HTTP ${resp.status}).`);
        }
        continue;
      }
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = (data.choices?.[0]?.message?.content || '').trim();
      if (!text) {
        errors.push(`${model}: استجابة فارغة`);
        continue;
      }
      // Strip optional markdown code fence if model wrapped JSON
      const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      return { text: cleaned, modelUsed: model, triedModels: chain };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${model}: ${msg.slice(0, 90)}`);
      if (/401|403|تم رفض مفتاح/.test(msg)) throw err;
    }
  }
  throw new Error(`فشلت نماذج FreeLLM التلقائية: ${errors.join(' | ')}`);
}

// Live API connection test — genuinely tests key + strongest free model fallback
app.post('/api/providers/test', async (req, res) => {
  const {
    providerMode = 'google_ai_studio',
    routingPolicy = 'best_free_auto',
    baseUrl = '',
  } = req.body ?? {};
  const testedAt = new Date().toISOString();
  const started = Date.now();

  if (providerMode === 'freellm_router') {
    const freellmKey = process.env.FREELLM_API_KEY || '';
    const candidateUrl = String(baseUrl || process.env.FREELLM_BASE_URL || '').trim();
    const validated = validateSafeOpenAIBaseUrl(candidateUrl);

    if (!freellmKey) {
      return res.json({
        providerMode: 'freellm_router',
        state: 'missing',
        testedAt,
        baseUrlUsed: candidateUrl,
        messageArabic: 'مفتاح FREELLM_API_KEY غير مُضاف في إعدادات الخادم (Secrets). أضفه ثم أعد الاختبار.',
      });
    }
    if (!validated.ok) {
      return res.json({
        providerMode: 'freellm_router',
        state: 'link_error',
        testedAt,
        baseUrlUsed: candidateUrl,
        messageArabic: validated.error,
      });
    }

    try {
      const modelsResp = await fetch(`${validated.url}/models`, {
        headers: {
          Authorization: `Bearer ${freellmKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(7000),
      });
      const latencyMs = Date.now() - started;

      if (modelsResp.status === 401 || modelsResp.status === 403) {
        return res.json({
          providerMode: 'freellm_router',
          state: 'missing',
          testedAt,
          latencyMs,
          baseUrlUsed: validated.url,
          messageArabic: `المفتاح مرفوض من الخادم (HTTP ${modelsResp.status}). تحقق من صلاحية FREELLM_API_KEY.`,
        });
      }
      if (!modelsResp.ok) {
        return res.json({
          providerMode: 'freellm_router',
          state: 'link_error',
          testedAt,
          latencyMs,
          baseUrlUsed: validated.url,
          messageArabic: `تعذر إتمام الربط مع المزوّد (HTTP ${modelsResp.status}).`,
        });
      }

      const json = (await modelsResp.json()) as { data?: Array<{ id?: string }> };
      const count = Array.isArray(json.data) ? json.data.length : 0;
      return res.json({
        providerMode: 'freellm_router',
        state: 'connected',
        testedAt,
        latencyMs,
        baseUrlUsed: validated.url,
        availableModelsCount: count,
        fallbackChain: getAutoFallbackModels('freellm_router', routingPolicy),
        messageArabic: `تم التحقق فعلياً من الاتصال بـ ${validated.url} (${count} نموذج متاح · ${latencyMs}ms).`,
      });
    } catch (err) {
      return res.json({
        providerMode: 'freellm_router',
        state: 'link_error',
        testedAt,
        latencyMs: Date.now() - started,
        baseUrlUsed: validated.url,
        messageArabic: `فشل الاتصال بـ ${validated.url}: ${err instanceof Error ? err.message.slice(0, 100) : 'تعذر الوصول'}`,
      });
    }
  }

  // Google AI Studio real live verification with automatic strongest-to-weaker fallback
  if (!process.env.GEMINI_API_KEY) {
    return res.json({
      providerMode: 'google_ai_studio',
      state: 'missing',
      testedAt,
      messageArabic: 'مفتاح GEMINI_API_KEY غير مُضاف في إعدادات الخادم (Secrets).',
    });
  }

  const chain = getAutoFallbackModels('google_ai_studio', routingPolicy);
  const attempts: string[] = [];

  for (const model of chain) {
    try {
      const attemptStart = Date.now();
      const ping = await ai.interactions.create({
        model,
        input: 'أجب بكلمة واحدة فقط: ok',
        store: false,
      });
      const out = (ping.output_text || '').trim();
      const latencyMs = Date.now() - attemptStart;
      if (out) {
        return res.json({
          providerMode: 'google_ai_studio',
          state: 'connected',
          testedAt,
          latencyMs,
          verifiedModel: model,
          fallbackChain: chain,
          messageArabic: `تم اختبار المفتاح فعلياً ويعمل! استجاب النموذج الأقوى المتاح (${model}) خلال ${latencyMs}ms.`,
        });
      }
      attempts.push(`${model}: استجابة فارغة`);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|PERMISSION_DENIED|401/.test(raw)) {
        return res.json({
          providerMode: 'google_ai_studio',
          state: 'missing',
          testedAt,
          latencyMs: Date.now() - started,
          fallbackChain: chain,
          messageArabic: 'المفتاح موجود في Secrets لكن تم رفضه (غير صالح أو بدون صلاحية).',
        });
      }
      attempts.push(`${model}: ${raw.slice(0, 70)}`);
    }
  }

  return res.json({
    providerMode: 'google_ai_studio',
    state: 'link_error',
    testedAt,
    latencyMs: Date.now() - started,
    fallbackChain: chain,
    messageArabic: `المفتاح موجود لكن تعذر التشغيل حالياً (قد يكون حد الحصة أو الشبكة): ${attempts.join(' · ')}`,
  });
});

// Shared helper: fetches GitHub tree and computes authoritative SHA-1 delta against local workspace
async function fetchGitHubDelta(repoUrlRaw: string, requestedBranch?: string) {
  const parsed = parseGitHubRepoInput(repoUrlRaw);
  if (!parsed) {
    throw Object.assign(
      new Error('رابط أو اسم مستودع GitHub غير صالح. مثال: owner/repo أو https://github.com/owner/repo'),
      { status: 400 }
    );
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'LawStudio-SmartUpdater',
  };

  const metaRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`,
    { headers, signal: AbortSignal.timeout(12000) }
  );
  if (!metaRes.ok) {
    if (metaRes.status === 404) {
      throw Object.assign(
        new Error(`لم يتم العثور على المستودع ${parsed.owner}/${parsed.repo} أو أنه مستودع خاص.`),
        { status: 404 }
      );
    }
    if (metaRes.status === 403) {
      throw Object.assign(
        new Error('تم بلوغ حد طلبات GitHub API المؤقت. يرجى المحاولة بعد قليل.'),
        { status: 429 }
      );
    }
    throw Object.assign(
      new Error(`تعذر الوصول إلى GitHub (رمز ${metaRes.status}).`),
      { status: metaRes.status }
    );
  }

  const repoMeta = (await metaRes.json()) as { default_branch?: string };
  const branch = String(requestedBranch || parsed.branch || repoMeta.default_branch || 'main').trim();
  if (!isSafeGitBranchName(branch)) {
    throw Object.assign(new Error('اسم الفرع غير صالح.'), { status: 400 });
  }

  const branchRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/branches/${encodeURIComponent(branch)}`,
    { headers, signal: AbortSignal.timeout(12000) }
  );
  if (!branchRes.ok) {
    throw Object.assign(
      new Error(`الفرع "${branch}" غير موجود في المستودع ${parsed.owner}/${parsed.repo}.`),
      { status: 404 }
    );
  }

  const branchData = (await branchRes.json()) as {
    commit?: {
      sha?: string;
      commit?: {
        message?: string;
        author?: { date?: string };
        tree?: { sha?: string };
      };
    };
  };

  const fullCommitSha = branchData.commit?.sha || '';
  if (!/^[a-f0-9]{40}$/i.test(fullCommitSha)) {
    throw Object.assign(new Error('تعذر قراءة بصمة الإصدار (commit SHA) من GitHub.'), { status: 502 });
  }
  const treeSha = branchData.commit?.commit?.tree?.sha || fullCommitSha;
  const commitMessage = (branchData.commit?.commit?.message || '').split('\n')[0];
  const commitDate = branchData.commit?.commit?.author?.date || '';

  const treeRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/git/trees/${encodeURIComponent(treeSha)}?recursive=1`,
    { headers, signal: AbortSignal.timeout(15000) }
  );
  if (!treeRes.ok) {
    throw Object.assign(new Error('تعذر قراءة شجرة ملفات المستودع من GitHub.'), { status: 502 });
  }

  const treeData = (await treeRes.json()) as {
    tree?: Array<{ path?: string; type?: string; sha?: string }>;
  };

  const remoteMap: Record<string, string> = {};
  for (const item of treeData.tree || []) {
    if (item.type === 'blob' && item.path && item.sha && isSafeRelativeUpdatePath(item.path)) {
      remoteMap[item.path] = item.sha;
    }
  }

  const rootDir = path.resolve(__dirname);
  const localMap = collectLocalFileHashes(rootDir);
  const delta = computeSmartDelta(localMap, remoteMap);

  return {
    owner: parsed.owner,
    repo: parsed.repo,
    branch,
    fullCommitSha,
    commitMessage,
    commitDate,
    delta,
    localCount: Object.keys(localMap).length,
    remoteCount: Object.keys(remoteMap).length,
  };
}

function resolveConfinedPath(rootDir: string, relPath: string): string | null {
  if (!isSafeRelativeUpdatePath(relPath)) return null;
  const base = path.resolve(rootDir);
  const resolved = path.resolve(base, relPath);
  if (!resolved.startsWith(base + path.sep)) return null;
  return resolved;
}

function scheduleServerRestart(rootDir: string): 'self' | 'reload' {
  // On managed cloud hosts, reload the UI cleanly without killing the host supervisor
  if (process.env.K_SERVICE) {
    return 'reload';
  }
  if (restartScheduled) return 'self';
  restartScheduled = true;

  setTimeout(() => {
    let launched = false;
    const launchReplacement = () => {
      if (launched) return;
      launched = true;
      try {
        const child = spawn(
          process.execPath,
          [...process.execArgv, ...process.argv.slice(1)],
          {
            cwd: rootDir,
            detached: true,
            stdio: 'ignore',
            env: process.env,
          }
        );
        child.unref();
      } catch (err) {
        console.error('Failed to spawn updated server process:', err);
      } finally {
        process.exit(0);
      }
    };

    if (currentServer) {
      currentServer.close(() => launchReplacement());
      // Failsafe in case keep-alive sockets linger
      setTimeout(() => launchReplacement(), 1800).unref();
    } else {
      launchReplacement();
    }
  }, 650);

  return 'self';
}

// Smart GitHub Delta Update Checker (compares local Git Blob SHA-1 vs remote GitHub tree)
app.post('/api/updates/check', async (req, res) => {
  try {
    const { repoUrl = '', branch: requestedBranch } = req.body ?? {};
    const info = await fetchGitHubDelta(
      String(repoUrl),
      requestedBranch ? String(requestedBranch) : undefined
    );

    res.json({
      owner: info.owner,
      repo: info.repo,
      branch: info.branch,
      remoteCommitSha: info.fullCommitSha.slice(0, 8),
      remoteCommitMessage: info.commitMessage,
      remoteCommitDate: info.commitDate,
      checkedAt: new Date().toISOString(),
      added: info.delta.added,
      modified: info.delta.modified,
      deleted: info.delta.deleted,
      unchangedCount: info.delta.unchangedCount,
      totalLocalFiles: info.localCount,
      totalRemoteFiles: info.remoteCount,
      needsDependencyInstall: info.delta.needsDependencyInstall,
    });
  } catch (err) {
    const status = Number((err as { status?: number }).status) || 500;
    res.status(status).json({
      error: err instanceof Error ? err.message : 'تعذر فحص التحديثات من GitHub',
    });
  }
});

// Apply smart GitHub delta update atomically and automatically restart the app
app.post('/api/updates/apply', async (req, res) => {
  if (updateInProgress) {
    return res.status(409).json({ error: 'يوجد تحديث قيد التطبيق حالياً، يرجى الانتظار.' });
  }
  updateInProgress = true;

  try {
    const { repoUrl = '', branch: requestedBranch, applyDeletes = true } = req.body ?? {};
    const info = await fetchGitHubDelta(
      String(repoUrl),
      requestedBranch ? String(requestedBranch) : undefined
    );
    const rootDir = path.resolve(__dirname);

    const filesToPull = [...info.delta.added, ...info.delta.modified];
    const filesToDelete = applyDeletes ? info.delta.deleted : [];

    if (filesToPull.length === 0 && filesToDelete.length === 0) {
      return res.json({
        ok: true,
        targetCommitSha: info.fullCommitSha.slice(0, 8),
        appliedAdded: 0,
        appliedModified: 0,
        appliedDeleted: 0,
        skippedCount: info.delta.unchangedCount,
        installedDeps: false,
        restarting: false,
        restartMode: 'reload',
        previousBootId: SERVER_BOOT_ID,
        messageArabic: 'الأداة محدّثة بالكامل بالفعل ولا توجد ملفات بحاجة للتعديل.',
      });
    }

    // Download all changed files into memory first so partial failures never corrupt workspace
    const stagedWrites: Array<{ absPath: string; relPath: string; buffer: Buffer; isNew: boolean }> = [];
    for (const item of filesToPull) {
      const absPath = resolveConfinedPath(rootDir, item.path);
      if (!absPath) continue;

      if (fs.existsSync(absPath) && fs.lstatSync(absPath).isSymbolicLink()) {
        continue;
      }

      const encodedPath = item.path
        .replace(/\\/g, '/')
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(info.owner)}/${encodeURIComponent(info.repo)}/${info.fullCommitSha}/${encodedPath}`;

      const fileRes = await fetch(rawUrl, {
        headers: { 'User-Agent': 'LawStudio-SmartUpdater' },
        signal: AbortSignal.timeout(15000),
      });
      if (!fileRes.ok) {
        return res.status(502).json({
          error: `تعذر تحميل الملف "${item.path}" من GitHub (رمز ${fileRes.status}). لم يتم تعديل ملفاتك المحلية.`,
        });
      }

      const arrayBuf = await fileRes.arrayBuffer();
      if (arrayBuf.byteLength > 10 * 1024 * 1024) {
        return res.status(400).json({
          error: `حجم الملف "${item.path}" يتجاوز الحد الآمن (10MB). تم إلغاء التطبيق.`,
        });
      }

      stagedWrites.push({
        absPath,
        relPath: item.path,
        buffer: Buffer.from(arrayBuf),
        isNew: item.status === 'added',
      });
    }

    // Commit staged writes atomically
    let appliedAdded = 0;
    let appliedModified = 0;
    for (const entry of stagedWrites) {
      const dir = path.dirname(entry.absPath);
      fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${entry.absPath}.lawupdate.tmp`;
      fs.writeFileSync(tmpPath, entry.buffer);
      fs.renameSync(tmpPath, entry.absPath);
      if (entry.isNew) appliedAdded++;
      else appliedModified++;
    }

    // Safely remove deleted files strictly inside rootDir
    let appliedDeleted = 0;
    for (const item of filesToDelete) {
      const absPath = resolveConfinedPath(rootDir, item.path);
      if (!absPath || !fs.existsSync(absPath)) continue;
      const stat = fs.lstatSync(absPath);
      if (stat.isFile()) {
        fs.unlinkSync(absPath);
        appliedDeleted++;
      }
    }

    // Only run npm install when package.json actually changed
    let installedDeps = false;
    if (info.delta.needsDependencyInstall) {
      try {
        if (process.platform === 'win32') {
          execFileSync('cmd.exe', ['/d', '/s', '/c', 'npm install'], {
            cwd: rootDir,
            stdio: 'pipe',
            timeout: 180000,
          });
        } else {
          execFileSync('npm', ['install'], {
            cwd: rootDir,
            stdio: 'pipe',
            timeout: 180000,
          });
        }
        installedDeps = true;
      } catch (depErr) {
        const stderr = String((depErr as { stderr?: Buffer | string }).stderr || '');
        const msg = stderr.trim().slice(0, 260) || (depErr instanceof Error ? depErr.message : '');
        return res.status(500).json({
          error: `تم تحديث الملفات لكن فشل تثبيت الحزم (npm install): ${msg}`,
        });
      }
    }

    const restartMode = scheduleServerRestart(rootDir);
    return res.json({
      ok: true,
      targetCommitSha: info.fullCommitSha.slice(0, 8),
      appliedAdded,
      appliedModified,
      appliedDeleted,
      skippedCount: info.delta.unchangedCount,
      installedDeps,
      restarting: true,
      restartMode,
      previousBootId: SERVER_BOOT_ID,
      messageArabic:
        restartMode === 'self'
          ? 'تم تطبيق التحديث بنجاح — جاري إغلاق الأداة وإعادة تشغيلها تلقائياً...'
          : 'تم تطبيق التحديث بنجاح — جاري إعادة تحميل الواجهة...',
    });
  } catch (err) {
    const status = Number((err as { status?: number }).status) || 500;
    return res.status(status).json({
      error: err instanceof Error ? err.message : 'تعذر تطبيق التحديث الذكي.',
    });
  } finally {
    updateInProgress = false;
  }
});

// Suggest viral Arabic story topics matching the active reference style
app.post('/api/suggest-topics', async (req, res) => {
  try {
    const {
      referenceStyle = '',
      targetDurationSec = 10,
      providerMode = 'google_ai_studio',
      routingPolicy = 'best_free_auto',
      baseUrl = '',
    } = req.body ?? {};

    const sys =
      'أنت كاتب محتوى عربي محترف متخصص في قصص "لو..." الكرتونية السريعة والساخرة. أرجع JSON array فقط (حقول: title, hook, estimatedSec) دون أي نص إضافي.';
    const prompt = `اقترح 4 مواضيع جذابة وسريعة لقصص كرتونية عربية بأسلوب المرجع التالي (المدة المستهدفة: ${Number(targetDurationSec) || 10} ثوانٍ):
${String(referenceStyle).slice(0, 1200)}

اجعل كل موضوع بصيغة "لو ..." مع خطاف افتتاحي قصير جداً ومشوق.`;

    const result =
      providerMode === 'freellm_router'
        ? await runOpenAICompatibleWithFallback({
            baseUrlRaw: String(baseUrl || ''),
            routingPolicy,
            systemInstruction: sys,
            input: prompt,
          })
        : await (async () => {
            if (!process.env.GEMINI_API_KEY) {
              throw new Error('مفتاح GEMINI_API_KEY غير مُضاف في إعدادات المشروع (Secrets).');
            }
            return runGeminiWithFallback({
              routingPolicy,
              systemInstruction: sys,
              input: prompt,
              schema: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    hook: { type: 'string' },
                    estimatedSec: { type: 'integer' },
                  },
                  required: ['title', 'hook', 'estimatedSec'],
                },
              },
            });
          })();

    const topics = JSON.parse(result.text || '[]');
    res.json({ topics, modelUsed: result.modelUsed });
  } catch (err) {
    const info = getAiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Generate full Arabic script structured by rapid visual beats & speakers
app.post('/api/generate-script', async (req, res) => {
  try {
    const {
      topic,
      targetDurationSec = 10,
      referenceStyle = '',
      dialect = 'عربية خليجية / بيضاء سينمائية',
      narratorName = 'الراوي',
      providerMode = 'google_ai_studio',
      routingPolicy = 'best_free_auto',
      baseUrl = '',
    } = req.body ?? {};

    if (!topic || String(topic).trim().length < 3) {
      return res.status(400).json({ error: 'يرجى كتابة الموضوع أولاً قبل التوليد.' });
    }

    const duration = Math.max(8, Math.min(180, Number(targetDurationSec) || 10));
    const approxWords = Math.round(duration * 2.7);
    const beatCount = Math.max(4, Math.min(16, Math.round(duration / 1.9)));

    const sys = `أنت كاتب سيناريو كرتوني عربي خبير بإيقاع القصص القصيرة السريعة.
اكتب بلهجة: ${dialect}.
اسم الراوي: ${narratorName}.
قواعد المرجع:
${String(referenceStyle).slice(0, 1500)}

التزم بأن تكون الجمل قصيرة وحماسية ومتوافقة مع مدة ${duration} ثانية (حوالي ${approxWords} كلمة موزعة على ${beatCount} مشاهد سريعة).
اختر لكل مشهد suggestedTemplate واحداً فقط من: bedroom_dialogue, whatsapp_scroll, split_phones, bank_popup, office_exterior, boss_car.
أرجع JSON object فقط يحتوي على beats و plainTranscript.`;
    const prompt = `اكتب سكريبت كامل للموضوع التالي: "${String(topic).trim()}"`;

    const result =
      providerMode === 'freellm_router'
        ? await runOpenAICompatibleWithFallback({
            baseUrlRaw: String(baseUrl || ''),
            routingPolicy,
            systemInstruction: sys,
            input: prompt,
          })
        : await (async () => {
            if (!process.env.GEMINI_API_KEY) {
              throw new Error('مفتاح GEMINI_API_KEY غير مُضاف في إعدادات المشروع (Secrets).');
            }
            return runGeminiWithFallback({
              routingPolicy,
              systemInstruction: sys,
              input: prompt,
              schema: {
                type: 'object',
                properties: {
                  beats: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        speaker: { type: 'string' },
                        text: { type: 'string' },
                        visualHint: { type: 'string' },
                        suggestedTemplate: {
                          type: 'string',
                          enum: [
                            'bedroom_dialogue',
                            'whatsapp_scroll',
                            'split_phones',
                            'bank_popup',
                            'office_exterior',
                            'boss_car',
                          ],
                        },
                        durationHintSec: { type: 'number' },
                      },
                      required: [
                        'speaker',
                        'text',
                        'visualHint',
                        'suggestedTemplate',
                        'durationHintSec',
                      ],
                    },
                  },
                  plainTranscript: { type: 'string' },
                },
                required: ['beats', 'plainTranscript'],
              },
            });
          })();

    const data = JSON.parse(result.text || '{}');
    const beats = Array.isArray(data.beats)
      ? data.beats.map((b: Record<string, unknown>, idx: number) => ({
          id: `beat-${Date.now()}-${idx}`,
          speaker: String(b.speaker || narratorName),
          text: String(b.text || ''),
          visualHint: String(b.visualHint || ''),
          suggestedTemplate: String(b.suggestedTemplate || 'bedroom_dialogue'),
          durationHintSec: Number(b.durationHintSec) || 1.8,
        }))
      : [];

    res.json({
      beats,
      plainTranscript: String(data.plainTranscript || ''),
      modelUsed: result.modelUsed,
    });
  } catch (err) {
    const info = getAiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Transcribe uploaded pre-recorded audio via gemini-3.5-transcribe
app.post('/api/transcribe-audio', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(400).json({
        error: 'يرجى التحقق من تفعيل GEMINI_API_KEY في إعدادات المشروع (Secrets).',
      });
    }
    const { audioBase64, mimeType = 'audio/mp3' } = req.body ?? {};
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      return res.status(400).json({ error: 'لم يتم إرسال ملف صوتي صالح للتفريغ.' });
    }

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: String(mimeType),
        },
        {
          type: 'text',
          text: 'فرّغ هذا الصوت باللغة العربية بدقة كاملة مع علامات الترقيم المناسبة دون إضافة أي تعليق.',
        },
      ],
      store: false,
    });

    const transcript = interaction.output_text?.trim() || '';
    res.json({ transcript, modelUsed: 'gemini-3.5-transcribe' });
  } catch (err) {
    const info = getAiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Optional: generate real Arabic voiceover WAV via gemini-3.8-flash-lite-tts
app.post('/api/generate-tts', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(400).json({
        error: 'يرجى التحقق من تفعيل GEMINI_API_KEY في إعدادات المشروع (Secrets).',
      });
    }
    const { text, voice = 'Charon' } = req.body ?? {};
    if (!text || String(text).trim().length < 2) {
      return res.status(400).json({ error: 'النص فارغ ولا يمكن تحويله لصوت.' });
    }

    // Strip speaker prefixes for clean single-narrator read
    const cleanedText = String(text)
      .split('\n')
      .map((line) => line.replace(/^[\u0600-\u06FFa-zA-Z0-9_\s]{2,18}\s*[:：]\s*/, '').trim())
      .filter(Boolean)
      .join(' ');

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: cleanedText,
          annotations: [
            {
              type: 'speech_metadata',
              style: 'Fast, dramatic Arabic storyteller narrator with energetic crisp pacing',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'ar-SA',
            voice: String(voice),
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      return res.status(502).json({ error: 'لم يُرجع نموذج الصوت بيانات صوتية صالحة.' });
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
      modelUsed: 'gemini-3.8-flash-lite-tts',
    });
  } catch (err) {
    const info = getAiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Direct scenes / storyboard from sub-second aligned words matching reference style
app.post('/api/generate-storyboard', async (req, res) => {
  try {
    const {
      words = [],
      totalDurationMs = 10000,
      referenceStyle = '',
      providerMode = 'google_ai_studio',
      routingPolicy = 'best_free_auto',
      baseUrl = '',
    } = req.body ?? {};

    if (!Array.isArray(words) || words.length === 0) {
      return res.status(400).json({ error: 'لا توجد كلمات مفرّغة لبناء المشاهد.' });
    }

    const compactWords = words
      .map(
        (w: { word: string; startMs: number; endMs: number; speaker?: string }) =>
          `[${w.startMs}-${w.endMs}ms] ${w.speaker || 'الراوي'}: ${w.word}`
      )
      .join(' | ');

    const sys = `أنت مخرج أنيميشن كرتوني عربي خبير بأسلوب فيديو المرجع (لقطات سريعة كل 1.5-2.5 ثانية).
قسّم الكلمات الموقّتة بالملي ثانية إلى مشاهد متصلة تغطي كامل المدة من 0 إلى ${Number(totalDurationMs)}ms بدون فجوات.
القوالب المتاحة فقط: bedroom_dialogue, whatsapp_scroll, split_phones, bank_popup, office_exterior, boss_car.
حركات الكاميرا المتاحة فقط: zoom_in, zoom_out, pan_left, pan_right, shake_pop, static_hold.
أرجع JSON array فقط.
أسلوب المرجع: ${String(referenceStyle).slice(0, 800)}`;
    const prompt = `الكلمات الموقّتة بالملي ثانية:\n${compactWords}`;

    const result =
      providerMode === 'freellm_router'
        ? await runOpenAICompatibleWithFallback({
            baseUrlRaw: String(baseUrl || ''),
            routingPolicy,
            systemInstruction: sys,
            input: prompt,
          })
        : await (async () => {
            if (!process.env.GEMINI_API_KEY) {
              throw new Error('مفتاح GEMINI_API_KEY غير مُضاف في إعدادات المشروع (Secrets).');
            }
            return runGeminiWithFallback({
              routingPolicy,
              systemInstruction: sys,
              input: prompt,
              schema: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    template: {
                      type: 'string',
                      enum: [
                        'bedroom_dialogue',
                        'whatsapp_scroll',
                        'split_phones',
                        'bank_popup',
                        'office_exterior',
                        'boss_car',
                      ],
                    },
                    startMs: { type: 'integer' },
                    endMs: { type: 'integer' },
                    speaker: { type: 'string' },
                    cameraMotion: {
                      type: 'string',
                      enum: [
                        'zoom_in',
                        'zoom_out',
                        'pan_left',
                        'pan_right',
                        'shake_pop',
                        'static_hold',
                      ],
                    },
                    captionSummary: { type: 'string' },
                    buildingName: { type: 'string' },
                    highlightAmount: { type: 'string' },
                  },
                  required: [
                    'title',
                    'template',
                    'startMs',
                    'endMs',
                    'speaker',
                    'cameraMotion',
                    'captionSummary',
                  ],
                },
              },
            });
          })();

    const parsed = JSON.parse(result.text || '[]');
    const scenes = Array.isArray(parsed)
      ? parsed.map((s: Record<string, unknown>, idx: number) => ({
          id: `scene-${Date.now()}-${idx}`,
          title: String(s.title || `مشهد ${idx + 1}`),
          template: String(s.template || 'bedroom_dialogue'),
          startMs: Math.max(0, Number(s.startMs) || 0),
          endMs: Math.max(400, Number(s.endMs) || 2000),
          speaker: String(s.speaker || 'الراوي'),
          cameraMotion: String(s.cameraMotion || 'zoom_in'),
          captionSummary: String(s.captionSummary || ''),
          buildingName: s.buildingName ? String(s.buildingName) : undefined,
          highlightAmount: s.highlightAmount ? String(s.highlightAmount) : undefined,
          chatUnreadStart: 27 + idx * 3,
          chatUnreadEnd: 47,
        }))
      : [];

    res.json({ scenes, modelUsed: result.modelUsed });
  } catch (err) {
    const info = getAiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Mount Vite middleware in dev, static dist in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
      plugins: [
        {
          name: 'disable-vite-client-ws-connect',
          enforce: 'post',
          transform(code, id) {
            if (
              id.includes('vite/dist/client/client.mjs') ||
              id.includes('/@vite/client')
            ) {
              return code
                .replace(
                  'await wsTransport.connect(handlers);',
                  'return; /* HMR WebSocket disabled in middleware mode */'
                )
                .replace(
                  'await wsTransport.disconnect();',
                  'return;'
                )
                .replace(
                  'wsTransport.send(data);',
                  '/* no-op when HMR WebSocket is disabled */'
                );
            }
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  currentServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Law Studio server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
