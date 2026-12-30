import type {
  ProjectState,
  ReferenceProfile,
  ScriptBeat,
  ToolchainItem,
} from '../types/studio';
import {
  alignWordsToAudio,
  buildSyntheticEnvelope,
} from '../utils/studioLogic';

export const DEFAULT_REFERENCES: ReferenceProfile[] = [
  {
    id: 'ref-law-cartoon',
    name: 'مرجع «لو» — كرتون قصصي سريع',
    brandMark: 'لو',
    narratorName: 'الراوي',
    accentColor: '#f59e0b',
    hudAccentColor: '#14b8a6',
    dayBadgeText: 'اليوم الأول',
    startClockLabel: '09:15 ص',
    dialect: 'عربية خليجية / بيضاء سينمائية',
    pacingSecPerShot: 1.8,
    outlineWidth: 3,
    isDefault: true,
    writingStyleRules: `اكتب قصة خيالية ساخرة وسريعة بأسلوب «لو...» القصصي.
- ابدأ بخطاف حواري مباشر صادم في أول ثانيتين (مثلاً: نورة: والله إنك مو طبيعي!).
- انتقل فوراً لتصعيد بصري من الحياة اليومية العربية (قروب الواتساب، رسائل صوتية، إشعارات البنك، سناب وستوريات، أمام الشركة، المدير في السيارة).
- اجعل كل جملة قصيرة وحادة بين 4 إلى 9 كلمات بعلامات ترقيم مشوّقة (! … ؟).
- وزّع المشاهد بحيث يتغير الكادر كل 1.5 إلى 2.5 ثانية مع إبراز كلمة مفتاحية في كل جملة.
- التزم بنهاية معلّقة أو ضحكة درامية ساخرة تدفع المشاهد لإكمال القصة.`,
    sampleVideos: [
      {
        id: 'ref-vid-1',
        label: 'المرجع الأول (00:00 – 00:10)',
        src: '/assets/aistudio/1206__1__13__0c315e6c.mp4',
        durationSec: 10.05,
        resolution: '1948×1080',
        fps: 30,
        notes: 'افتتاحية الغرفة، ثم قروب الواتساب مع رسائل صوتية وخروج الموظفين، ثم تقسيم الشاشة المزدوجة.',
      },
      {
        id: 'ref-vid-2',
        label: 'المرجع الثاني (00:00 – 00:10)',
        src: '/assets/aistudio/1206__1__14__df9de664.mp4',
        durationSec: 10.01,
        resolution: '1948×1080',
        fps: 30,
        notes: 'تتمة تقسيم الجوالين، إشعار مليون دولار، خروج فيصل أمام مجموعة الراشد، وصول أبو راشد في السيارة.',
      },
    ],
  },
  {
    id: 'ref-vox-explainer',
    name: 'مرجع «شرح بصري» — إيقاع وثائقي',
    brandMark: 'س',
    narratorName: 'المعلّق',
    accentColor: '#38bdf8',
    hudAccentColor: '#f59e0b',
    dayBadgeText: 'الحلقة 01',
    startClockLabel: '00:00',
    dialect: 'عربية فصحى مبسطة',
    pacingSecPerShot: 2.5,
    outlineWidth: 2,
    isDefault: false,
    writingStyleRules: `اكتب سكريبت شرح سريع بأسلوب الوثائقيات البصرية.
- ابدأ بسؤال غير متوقع يربط الظاهرة بحياة المشاهد.
- قسّم الفكرة إلى مشاهد سريعة مع أرقام واضحة وجمل قصيرة.
- أظهر الكلمات المفتاحية بتمييز بصري لحظة نطقها.`,
    sampleVideos: [],
  },
];

const DEMO_BEATS: ScriptBeat[] = [
  {
    id: 'b-1',
    speaker: 'نورة',
    text: 'والله إنك مو طبيعي!',
    visualHint: 'غرفة نوم مضاءة بالشمس، نورة مصدومة وتلوح بيدها أمام فيصل',
    suggestedTemplate: 'bedroom_dialogue',
    durationHintSec: 1.7,
  },
  {
    id: 'b-2',
    speaker: 'الراوي',
    text: 'فتح فيصل جواله وشاف قروب الدوام في الواتساب مشتعل!',
    visualHint: 'شاشة جوال مائلة بتمرير سريع لرسائل واتساب ورسائل صوتية وخروج أعضاء',
    suggestedTemplate: 'whatsapp_scroll',
    durationHintSec: 2.1,
  },
  {
    id: 'b-3',
    speaker: 'الراوي',
    text: 'والناس في السناب يصورون حساباتهم البنكية ويكتبون: وداعاً للدوام للأبد!',
    visualHint: 'شاشة مقسومة بقطر مائل مع يدين تمسكان جوالين: رصيد مليون دولار وقروب الدوام',
    suggestedTemplate: 'split_phones',
    durationHintSec: 2.1,
  },
  {
    id: 'b-4',
    speaker: 'الراوي',
    text: 'مليون دولار في حساب كل موظف، وداعاً للدوام للأبد!',
    visualHint: 'شاشة منبثقة داكنة تعرض رصيد 1,000,000.00 دولار وشخصية تحتفل',
    suggestedTemplate: 'bank_popup',
    durationHintSec: 1.3,
  },
  {
    id: 'b-5',
    speaker: 'الراوي',
    text: 'نزل الشارع ومر من عند شركتهم مجموعة الراشد…',
    visualHint: 'واجهة زجاجية لشركة مجموعة الراشد مع نخلة وموظفين بالخلف وفيصل بالأمام',
    suggestedTemplate: 'office_exterior',
    durationHintSec: 1.4,
  },
  {
    id: 'b-6',
    speaker: 'الراوي',
    text: 'لقى مديره أبو راشد واقف عند الباب، يضحك بصوت عالي!',
    visualHint: 'سيارة فاخرة داكنة تتوقف أمام الباب والمدير أبو راشد يرتدي نظارة شمسية ويضحك',
    suggestedTemplate: 'boss_car',
    durationHintSec: 1.4,
  },
];

const DEMO_TRANSCRIPT = `نورة: والله إنك مو طبيعي!
الراوي: فتح فيصل جواله وشاف قروب الدوام في الواتساب مشتعل!
الراوي: كل موظف يرسل رسالة صوتية ويطلع من القروب، والناس في السناب يصورون شاشة حساباتهم البنكية ويكتبون وداعاً للدوام للأبد!
الراوي: نزل الشارع يشم هوا ومر من عند شركتهم مجموعة الراشد، لقى مديره أبو راشد واقف عند الباب يضحك بصوت عالي!`;

export function createEmptyProject(referenceId?: string): ProjectState {
  return {
    topic: '',
    targetDurationSec: 10,
    beats: [],
    rawTranscript: '',
    words: [],
    scenes: [],
    activeReferenceId: referenceId || DEFAULT_REFERENCES[0].id,
    audio: {
      name: '',
      durationMs: 0,
      sampleRate: 0,
      objectUrl: null,
      source: 'empty',
      envelope: [],
    },
  };
}

export function createInitialDemoProject(): ProjectState {
  const durationMs = 10000;
  const envelope = buildSyntheticEnvelope(durationMs, 36, 96);
  const words = alignWordsToAudio(DEMO_TRANSCRIPT, durationMs, envelope, 'الراوي');

  const scenes = [
    {
      id: 'scene-1',
      title: 'مشهد 1: حوار الغرفة',
      template: 'bedroom_dialogue' as const,
      startMs: 0,
      endMs: 1650,
      speaker: 'نورة',
      cameraMotion: 'zoom_in' as const,
      captionSummary: 'والله إنك مو طبيعي!',
      characterMood: 'shocked' as const,
    },
    {
      id: 'scene-2',
      title: 'مشهد 2: قروب الواتساب مشتعل',
      template: 'whatsapp_scroll' as const,
      startMs: 1650,
      endMs: 3900,
      speaker: 'الراوي',
      cameraMotion: 'zoom_in' as const,
      captionSummary: 'فتح فيصل جواله وشاف قروب الدوام مشتعل',
      chatUnreadStart: 27,
      chatUnreadEnd: 47,
      chatMessages: [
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
      ],
    },
    {
      id: 'scene-3',
      title: 'مشهد 3: شاشة مزدوجة للجوالين',
      template: 'split_phones' as const,
      startMs: 3900,
      endMs: 5750,
      speaker: 'الراوي',
      cameraMotion: 'zoom_out' as const,
      captionSummary: 'الناس في السناب يصورون حساباتهم البنكية',
      highlightAmount: '$1,000,000.00',
      chatUnreadStart: 40,
      chatUnreadEnd: 52,
    },
    {
      id: 'scene-4',
      title: 'مشهد 4: إشعار المليون دولار',
      template: 'bank_popup' as const,
      startMs: 5750,
      endMs: 6950,
      speaker: 'الراوي',
      cameraMotion: 'shake_pop' as const,
      captionSummary: 'وداعاً للدوام للأبد!',
      highlightAmount: '$1,000,000.00',
      characterMood: 'happy' as const,
    },
    {
      id: 'scene-5',
      title: 'مشهد 5: أمام مجموعة الراشد',
      template: 'office_exterior' as const,
      startMs: 6950,
      endMs: 8350,
      speaker: 'الراوي',
      cameraMotion: 'zoom_in' as const,
      captionSummary: 'نزل الشارع ومر من عند شركتهم مجموعة الراشد',
      buildingName: 'مجموعة الراشد',
    },
    {
      id: 'scene-6',
      title: 'مشهد 6: المدير أبو راشد يضحك',
      template: 'boss_car' as const,
      startMs: 8350,
      endMs: 10000,
      speaker: 'الراوي',
      cameraMotion: 'pan_left' as const,
      captionSummary: 'لقى مديره أبو راشد يضحك بصوت عالي!',
      buildingName: 'مجموعة الراشد',
      characterMood: 'laughing' as const,
    },
  ];

  return {
    topic: 'لو نزل مليون دولار في حساب كل موظف بنفس اللحظة',
    targetDurationSec: 10,
    beats: DEMO_BEATS,
    rawTranscript: DEMO_TRANSCRIPT,
    words,
    scenes,
    activeReferenceId: DEFAULT_REFERENCES[0].id,
    audio: {
      name: 'نموذج صوتي مرجعي (10 ثوانٍ)',
      durationMs,
      sampleRate: 44100,
      objectUrl: null,
      source: 'demo_ref',
      envelope,
    },
  };
}

export const TOOLCHAIN_CATALOG: ToolchainItem[] = [
  // Engine layer
  {
    id: 'remotion',
    name: 'Remotion',
    category: 'engine',
    roleArabic: 'محرك بناء وتقطيع الفيديو بالإطارات (30fps) والربط بين المشاهد',
    activeInWeb: true,
    desktopCommand: 'npm i remotion @remotion/cli',
    includedInPipeline: true,
  },
  {
    id: 'hyperframes',
    name: 'HyperFrames',
    category: 'engine',
    roleArabic: 'توقيت الإطارات الدقيقة وإخراج اللقطات عالية التزامن',
    activeInWeb: true,
    includedInPipeline: true,
  },
  {
    id: 'motion-canvas',
    name: 'Motion Canvas',
    category: 'engine',
    roleArabic: 'تحريك الأشكال المتجهة والرسوم التوضيحية برمجياً',
    activeInWeb: true,
    includedInPipeline: true,
  },
  {
    id: 'openmontage',
    name: 'OpenMontage',
    category: 'engine',
    roleArabic: 'تجميع المشاهد والتايم لاين والمؤثرات في مونتاج موحّد',
    activeInWeb: true,
    includedInPipeline: true,
  },
  // Motion layer
  {
    id: 'gsap',
    name: 'GSAP',
    category: 'motion',
    roleArabic: 'منحنيات التسارع، حركة الكاميرا السريعة، والانتقالات المرنة',
    activeInWeb: true,
    desktopCommand: 'npm i gsap',
    includedInPipeline: true,
  },
  {
    id: 'motion',
    name: 'Motion / Anime.js',
    category: 'motion',
    roleArabic: 'انبثاق الكلمات المفتاحية والحركات النابضية للواجهات والشخصيات',
    activeInWeb: true,
    desktopCommand: 'npm i motion animejs',
    includedInPipeline: true,
  },
  {
    id: 'roughjs',
    name: 'Rough.js / Hand-Drawn',
    category: 'motion',
    roleArabic: 'رسم الخطوط الكرتونية الجريئة والحدود اليدوية بأسلوب المرجع',
    activeInWeb: true,
    desktopCommand: 'npm i roughjs',
    includedInPipeline: true,
  },
  {
    id: 'threejs',
    name: 'Three.js / LottieFiles / Mo.js',
    category: 'motion',
    roleArabic: 'طبقات عمق اختيارية ومؤثرات جسيمات واحتفالات الإشعارات',
    activeInWeb: false,
    desktopCommand: 'npm i three lottie-web',
    includedInPipeline: false,
  },
  {
    id: 'manim',
    name: 'Manim',
    category: 'motion',
    roleArabic: 'مشاهد الأرقام والبيانات والرسوم الهندسية (تعمل محلياً عبر Python)',
    activeInWeb: false,
    desktopCommand: 'pip install manim',
    includedInPipeline: false,
  },
  // Audio & Alignment layer
  {
    id: 'whisperx',
    name: 'WhisperX',
    category: 'audio',
    roleArabic: 'تفريغ ومحاذاة الكلمات تحت الثانية بدقة أجزاء من الثانية',
    activeInWeb: true,
    desktopCommand: 'pip install whisperx',
    includedInPipeline: true,
  },
  {
    id: 'vibevoice-asr',
    name: 'VibeVoice / VibeVoice-ASR',
    category: 'audio',
    roleArabic: 'فهم سرعة المتحدث، التوقفات، وتوزيع الأصوات والتفريغ الفوري',
    activeInWeb: true,
    includedInPipeline: true,
  },
  {
    id: 'auto-editor',
    name: 'Auto-Editor',
    category: 'audio',
    roleArabic: 'اكتشاف الفراغات الصامتة وقص الإيقاع تلقائياً حسب الطاقة الصوتية',
    activeInWeb: true,
    desktopCommand: 'pip install auto-editor',
    includedInPipeline: true,
  },
  // Export layer
  {
    id: 'ffmpeg',
    name: 'FFmpeg',
    category: 'export',
    roleArabic: 'دمج الصوت مع الصورة وتصدير الفيديو النهائي بجودة 1080p / MP4',
    activeInWeb: true,
    desktopCommand: 'winget install Gyan.FFmpeg',
    includedInPipeline: true,
  },
  {
    id: 'yt-dlp',
    name: 'yt-dlp',
    category: 'export',
    roleArabic: 'استيراد مراجع الفيديو لتحليل الأسلوب البصري محلياً',
    activeInWeb: false,
    desktopCommand: 'pip install yt-dlp',
    includedInPipeline: false,
  },
  // Creative Skills layer
  {
    id: 'design-dna',
    name: 'Design DNA & Video Shotcraft',
    category: 'skills',
    roleArabic: 'استخلاص هوية المرجع (الألوان، الكورنر HUD، إيقاع القطع كل 1.8 ثانية)',
    activeInWeb: true,
    includedInPipeline: true,
  },
  {
    id: 'vox-explainer',
    name: 'Vox / Anything2Explainer',
    category: 'skills',
    roleArabic: 'تحويل الأفكار القصصية والسيناريو إلى خطة مشاهد متتابعة',
    activeInWeb: true,
    includedInPipeline: true,
  },
  {
    id: 'remotion-skills',
    name: 'Claude Remotion & Motion Design Skills',
    category: 'skills',
    roleArabic: 'تنسيق قواعد التحريك والأنيميشن مع الشرح والتعليق العربي',
    activeInWeb: true,
    includedInPipeline: true,
  },
  {
    id: 'stickman-handdraw',
    name: 'Stickman / Paint MV / Anidoodle / Herk Edit Kit',
    category: 'skills',
    roleArabic: 'قوالب الشخصيات الكرتونية وتعبيرات الوجه وحركة الأيدي والإيماءات',
    activeInWeb: true,
    includedInPipeline: true,
  },
];

export const INITIAL_TOPIC_SUGGESTIONS = [
  {
    title: 'لو نزل مليون دولار في حساب كل موظف بنفس اللحظة',
    hook: 'نورة: والله إنك مو طبيعي! — قروب الدوام ينفجر بالرسائل الصوتية والاستقالات.',
    estimatedSec: 10,
  },
  {
    title: 'لو اختفى الإنترنت من المدينة 24 ساعة فقط',
    hook: 'فجأة كل الجوالات صارت طوب، والناس نزلت الشارع تدور على شبكة!',
    estimatedSec: 30,
  },
  {
    title: 'لو صار كل شخص يسمع أفكار مديره في المكتب',
    hook: 'في الاجتماع الصباحي… كل ابتسامة وراها مصيبة مختلفة!',
    estimatedSec: 30,
  },
  {
    title: 'لو رجع سعر البنزين والقهوة إلى ريال واحد ليوم كامل',
    hook: 'الزحمة بدأت قبل الفجر، وصاحب الكافيه قفل بابه من الصدمة!',
    estimatedSec: 15,
  },
];
