import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { GoogleGenAI } from '@google/genai';
import { fileURLToPath } from 'url';
import {
  computeSmartDelta,
  parseGitHubRepoInput,
  selectAutoModel,
  shouldIgnoreDeltaPath,
} from './src/utils/studioLogic';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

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

// Health, device tool probes & automatic model routing status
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
    providerMode: 'google_ai_studio',
    autoSelectedTextModel: auto.textModel,
    autoSelectedAudioModel: auto.transcribeModel,
    autoSelectedFastModel: auto.fastModel,
    routingPolicy: 'best_free_auto',
    ffmpegAvailable: ffmpeg.ok,
    ffprobeAvailable: ffprobe.ok,
    ffmpegVersion: ffmpeg.version,
    systemProbes,
  });
});

// Smart GitHub Delta Update Checker (compares local Git Blob SHA-1 vs remote GitHub tree)
app.post('/api/updates/check', async (req, res) => {
  try {
    const { repoUrl = '', branch: requestedBranch } = req.body ?? {};
    const parsed = parseGitHubRepoInput(String(repoUrl));
    if (!parsed) {
      return res.status(400).json({
        error: 'رابط أو اسم مستودع GitHub غير صالح. مثال: owner/repo أو https://github.com/owner/repo',
      });
    }

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'LawStudio-SmartUpdater',
    };

    const metaRes = await fetch(
      `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`,
      { headers }
    );
    if (!metaRes.ok) {
      if (metaRes.status === 404) {
        return res.status(404).json({
          error: `لم يتم العثور على المستودع ${parsed.owner}/${parsed.repo} أو أنه مستودع خاص.`,
        });
      }
      if (metaRes.status === 403) {
        return res.status(429).json({
          error: 'تم بلوغ حد طلبات GitHub API المؤقت. يرجى المحاولة بعد قليل.',
        });
      }
      return res.status(metaRes.status).json({
        error: `تعذر الوصول إلى GitHub (رمز ${metaRes.status}).`,
      });
    }

    const repoMeta = (await metaRes.json()) as { default_branch?: string };
    const branch = String(requestedBranch || parsed.branch || repoMeta.default_branch || 'main').trim();

    const branchRes = await fetch(
      `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/branches/${encodeURIComponent(branch)}`,
      { headers }
    );
    if (!branchRes.ok) {
      return res.status(404).json({
        error: `الفرع "${branch}" غير موجود في المستودع ${parsed.owner}/${parsed.repo}.`,
      });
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

    const commitSha = branchData.commit?.sha || '';
    const treeSha = branchData.commit?.commit?.tree?.sha || commitSha;
    const commitMessage = (branchData.commit?.commit?.message || '').split('\n')[0];
    const commitDate = branchData.commit?.commit?.author?.date || '';

    const treeRes = await fetch(
      `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${treeSha}?recursive=1`,
      { headers }
    );
    if (!treeRes.ok) {
      return res.status(502).json({ error: 'تعذر قراءة شجرة ملفات المستودع من GitHub.' });
    }

    const treeData = (await treeRes.json()) as {
      tree?: Array<{ path?: string; type?: string; sha?: string }>;
    };

    const remoteMap: Record<string, string> = {};
    for (const item of treeData.tree || []) {
      if (item.type === 'blob' && item.path && item.sha && !shouldIgnoreDeltaPath(item.path)) {
        remoteMap[item.path] = item.sha;
      }
    }

    const localMap = collectLocalFileHashes(path.resolve(__dirname));
    const delta = computeSmartDelta(localMap, remoteMap);

    res.json({
      owner: parsed.owner,
      repo: parsed.repo,
      branch,
      remoteCommitSha: commitSha.slice(0, 8),
      remoteCommitMessage: commitMessage,
      remoteCommitDate: commitDate,
      checkedAt: new Date().toISOString(),
      added: delta.added,
      modified: delta.modified,
      deleted: delta.deleted,
      unchangedCount: delta.unchangedCount,
      totalLocalFiles: Object.keys(localMap).length,
      totalRemoteFiles: Object.keys(remoteMap).length,
      needsDependencyInstall: delta.needsDependencyInstall,
    });
  } catch (err) {
    res.status(500).json({
      error: `تعذر فحص التحديثات: ${err instanceof Error ? err.message : 'خطأ غير متوقع'}`,
    });
  }
});

// Suggest viral Arabic story topics matching the active reference style
app.post('/api/suggest-topics', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(400).json({
        error: 'يرجى التحقق من تفعيل GEMINI_API_KEY في إعدادات المشروع (Secrets).',
      });
    }
    const {
      referenceStyle = '',
      targetDurationSec = 10,
      providerMode = 'google_ai_studio',
      routingPolicy = 'best_free_auto',
    } = req.body ?? {};

    const auto = selectAutoModel(providerMode, routingPolicy);
    const interaction = await ai.interactions.create({
      model: auto.textModel,
      system_instruction:
        'أنت كاتب محتوى عربي محترف متخصص في قصص "لو..." الكرتونية السريعة والساخرة. أرجع JSON فقط مطابقاً للمخطط المطلوب دون أي نص إضافي.',
      input: `اقترح 4 مواضيع جذابة وسريعة لقصص كرتونية عربية بأسلوب المرجع التالي (المدة المستهدفة: ${Number(targetDurationSec) || 10} ثوانٍ):
${String(referenceStyle).slice(0, 1200)}

اجعل كل موضوع بصيغة "لو ..." مع خطاف افتتاحي قصير جداً ومشوق.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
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
      },
      store: false,
    });

    const jsonText = interaction.output_text?.trim() || '[]';
    const topics = JSON.parse(jsonText);
    res.json({ topics, modelUsed: auto.textModel });
  } catch (err) {
    const info = getAiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Generate full Arabic script structured by rapid visual beats & speakers
app.post('/api/generate-script', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(400).json({
        error: 'يرجى التحقق من تفعيل GEMINI_API_KEY في إعدادات المشروع (Secrets).',
      });
    }
    const {
      topic,
      targetDurationSec = 10,
      referenceStyle = '',
      dialect = 'عربية خليجية / بيضاء سينمائية',
      narratorName = 'الراوي',
      providerMode = 'google_ai_studio',
      routingPolicy = 'best_free_auto',
    } = req.body ?? {};

    if (!topic || String(topic).trim().length < 3) {
      return res.status(400).json({ error: 'يرجى كتابة الموضوع أولاً قبل التوليد.' });
    }

    const duration = Math.max(8, Math.min(180, Number(targetDurationSec) || 10));
    const approxWords = Math.round(duration * 2.7);
    const beatCount = Math.max(4, Math.min(16, Math.round(duration / 1.9)));
    const auto = selectAutoModel(providerMode, routingPolicy);

    const interaction = await ai.interactions.create({
      model: auto.textModel,
      system_instruction: `أنت كاتب سيناريو كرتوني عربي خبير بإيقاع القصص القصيرة السريعة.
اكتب بلهجة: ${dialect}.
اسم الراوي: ${narratorName}.
قواعد المرجع:
${String(referenceStyle).slice(0, 1500)}

التزم بأن تكون الجمل قصيرة وحماسية ومتوافقة مع مدة ${duration} ثانية (حوالي ${approxWords} كلمة موزعة على ${beatCount} مشاهد سريعة).
اختر لكل مشهد suggestedTemplate واحداً فقط من: bedroom_dialogue, whatsapp_scroll, split_phones, bank_popup, office_exterior, boss_car.`,
      input: `اكتب سكريبت كامل للموضوع التالي: "${String(topic).trim()}"`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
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
      },
      store: false,
    });

    const data = JSON.parse(interaction.output_text?.trim() || '{}');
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
      modelUsed: auto.textModel,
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
    if (!process.env.GEMINI_API_KEY) {
      return res.status(400).json({
        error: 'يرجى التحقق من تفعيل GEMINI_API_KEY في إعدادات المشروع (Secrets).',
      });
    }
    const {
      words = [],
      totalDurationMs = 10000,
      referenceStyle = '',
      providerMode = 'google_ai_studio',
      routingPolicy = 'best_free_auto',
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

    const auto = selectAutoModel(providerMode, routingPolicy);
    const interaction = await ai.interactions.create({
      model: auto.textModel,
      system_instruction: `أنت مخرج أنيميشن كرتوني عربي خبير بأسلوب فيديو المرجع (لقطات سريعة كل 1.5-2.5 ثانية).
قسّم الكلمات الموقّتة بالملي ثانية إلى مشاهد متصلة تغطي كامل المدة من 0 إلى ${Number(totalDurationMs)}ms بدون فجوات.
القوالب المتاحة فقط: bedroom_dialogue, whatsapp_scroll, split_phones, bank_popup, office_exterior, boss_car.
حركات الكاميرا المتاحة فقط: zoom_in, zoom_out, pan_left, pan_right, shake_pop, static_hold.
أسلوب المرجع: ${String(referenceStyle).slice(0, 800)}`,
      input: `الكلمات الموقّتة بالملي ثانية:\n${compactWords}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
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
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '[]');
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
          buildingName: String(s.buildingName || 'مجموعة الراشد'),
          highlightAmount: String(s.highlightAmount || '$1,000,000.00'),
          chatUnreadStart: 27 + idx * 3,
          chatUnreadEnd: 47,
        }))
      : [];

    res.json({ scenes, modelUsed: auto.textModel });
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
      server: { middlewareMode: true },
      appType: 'spa',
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Law Studio server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
