export type StudioStage = 'topic' | 'audio' | 'video';

export type SceneTemplate =
  | 'bedroom_dialogue'
  | 'whatsapp_scroll'
  | 'split_phones'
  | 'bank_popup'
  | 'office_exterior'
  | 'boss_car';

export type CameraMotion =
  | 'zoom_in'
  | 'zoom_out'
  | 'pan_left'
  | 'pan_right'
  | 'shake_pop'
  | 'static_hold';

export interface ReferenceVideoAsset {
  id: string;
  label: string;
  src: string;
  durationSec: number;
  resolution: string;
  fps: number;
  notes: string;
}

export interface ReferenceProfile {
  id: string;
  name: string;
  brandMark: string;
  narratorName: string;
  accentColor: string;
  hudAccentColor: string;
  dayBadgeText: string;
  startClockLabel: string;
  writingStyleRules: string;
  pacingSecPerShot: number;
  dialect: string;
  outlineWidth: number;
  sampleVideos: ReferenceVideoAsset[];
  isDefault?: boolean;
}

export interface ScriptBeat {
  id: string;
  speaker: string;
  text: string;
  visualHint: string;
  suggestedTemplate: SceneTemplate;
  durationHintSec: number;
}

export interface WordTimestamp {
  id: string;
  word: string;
  speaker: string;
  startMs: number;
  endMs: number;
  emphasis?: boolean;
  confidence?: number;
}

export interface ChatMessageMock {
  id: string;
  sender: string;
  initial: string;
  color: string;
  text?: string;
  isVoice?: boolean;
  voiceDuration?: string;
  systemLeave?: boolean;
  timeLabel: string;
}

export interface ShotScene {
  id: string;
  title: string;
  template: SceneTemplate;
  startMs: number;
  endMs: number;
  speaker: string;
  cameraMotion: CameraMotion;
  captionSummary: string;
  buildingName?: string;
  highlightAmount?: string;
  chatUnreadStart?: number;
  chatUnreadEnd?: number;
  chatMessages?: ChatMessageMock[];
  characterMood?: 'shocked' | 'happy' | 'laughing' | 'neutral' | 'angry';
  accentTag?: string;
}

export interface AudioAssetInfo {
  name: string;
  durationMs: number;
  sampleRate: number;
  objectUrl: string | null;
  source: 'empty' | 'demo_ref' | 'uploaded' | 'tts_generated';
  envelope: number[];
  mimeType?: string;
  base64Data?: string;
}

export type ToolCheckState = 'untested' | 'connected' | 'link_error' | 'missing';

export interface SystemToolProbe {
  id: string;
  label: string;
  command: string;
  available: boolean;
  version?: string;
}

export interface DetailedToolProbe {
  id: string;
  name: string;
  category: 'browser' | 'system' | 'engine' | 'motion' | 'audio' | 'export';
  state: ToolCheckState;
  installed: boolean;
  linked: boolean;
  detailArabic: string;
  version?: string;
  installHint?: string;
}

export interface ProviderTestResult {
  providerMode: 'google_ai_studio' | 'freellm_router';
  state: ToolCheckState;
  testedAt: string;
  latencyMs?: number;
  verifiedModel?: string;
  fallbackChain?: string[];
  availableModelsCount?: number;
  baseUrlUsed?: string;
  messageArabic: string;
}

export interface ProviderStatus {
  providerMode: 'google_ai_studio' | 'freellm_router';
  aiReady: boolean;
  geminiKeyConfigured?: boolean;
  freellmKeyConfigured?: boolean;
  defaultFreellmBaseUrl?: string;
  autoSelectedTextModel: string;
  autoSelectedAudioModel: string;
  autoSelectedFastModel: string;
  routingPolicy: 'best_free_auto' | 'balanced_auto';
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  ffmpegVersion?: string;
  bootId?: string;
  systemProbes?: SystemToolProbe[];
}

export interface UpdateFileChange {
  path: string;
  status: 'added' | 'modified' | 'deleted';
  localSha?: string;
  remoteSha?: string;
}

export interface SmartUpdateReport {
  owner: string;
  repo: string;
  branch: string;
  remoteCommitSha: string;
  remoteCommitMessage: string;
  remoteCommitDate: string;
  checkedAt: string;
  added: UpdateFileChange[];
  modified: UpdateFileChange[];
  deleted: UpdateFileChange[];
  unchangedCount: number;
  totalLocalFiles: number;
  totalRemoteFiles: number;
  needsDependencyInstall: boolean;
}

export interface SmartUpdateApplyResult {
  ok: boolean;
  targetCommitSha: string;
  appliedAdded: number;
  appliedModified: number;
  appliedDeleted: number;
  skippedCount: number;
  installedDeps: boolean;
  restarting: boolean;
  restartMode: 'self' | 'reload';
  previousBootId: string;
  messageArabic: string;
}

export interface ToolchainItem {
  id: string;
  name: string;
  category: 'engine' | 'motion' | 'audio' | 'skills' | 'export';
  roleArabic: string;
  activeInWeb: boolean;
  desktopCommand?: string;
  includedInPipeline: boolean;
}

export interface TopicSuggestion {
  title: string;
  hook: string;
  estimatedSec: number;
}

export interface ProjectState {
  topic: string;
  targetDurationSec: number;
  beats: ScriptBeat[];
  rawTranscript: string;
  words: WordTimestamp[];
  scenes: ShotScene[];
  audio: AudioAssetInfo;
  activeReferenceId: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  stage: StudioStage;
  isDemo?: boolean;
  state: ProjectState;
}
