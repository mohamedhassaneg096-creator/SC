import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignWordsToAudio,
  buildDeterministicStoryboard,
  buildSyntheticEnvelope,
  classifyToolProbeState,
  computeSmartDelta,
  findActiveWordIndex,
  formatTimecodeMs,
  generateDesktopInstallerScript,
  generateSmartUpdateScript,
  getAutoFallbackModels,
  isSafeGitBranchName,
  isSafeRelativeUpdatePath,
  parseGitHubRepoInput,
  parseTimecodeToMs,
  parseTranscriptInput,
  selectAutoModel,
  validateSafeOpenAIBaseUrl,
} from './studioLogic';

test('selectAutoModel returns optimal free/auto models without manual model picking', () => {
  const googleSelection = selectAutoModel('google_ai_studio', 'best_free_auto');
  assert.equal(googleSelection.textModel, 'gemini-helium');
  assert.equal(googleSelection.transcribeModel, 'gemini-3.5-transcribe');
  assert.equal(googleSelection.ttsModel, 'gemini-3.8-flash-lite-tts');
  assert.ok(googleSelection.policyLabel.includes('تلقائي'));

  const freeLlmSelection = selectAutoModel('freellm_router', 'balanced_auto');
  assert.equal(freeLlmSelection.textModel, 'gemini-helium');
  assert.ok(freeLlmSelection.policyLabel.includes('FreeLLM'));
});

test('formatTimecodeMs produces accurate centisecond studio timecodes', () => {
  assert.equal(formatTimecodeMs(0), '00:00.00');
  assert.equal(formatTimecodeMs(1240), '00:01.24');
  assert.equal(formatTimecodeMs(65390), '01:05.39');
  assert.equal(parseTimecodeToMs('00:01:05,390'), 65390);
  assert.equal(parseTimecodeToMs('01:05.390'), 65390);
});

test('parseTranscriptInput parses speaker tags, plain text, SRT, and JSON word arrays', () => {
  const dialogue = parseTranscriptInput(
    'نورة: والله إنك مو طبيعي!\nالراوي: فتح فيصل جواله.'
  );
  assert.equal(dialogue[0].speaker, 'نورة');
  assert.equal(dialogue[0].word, 'والله');
  assert.equal(dialogue[4].speaker, 'الراوي');
  assert.equal(dialogue[4].word, 'فتح');

  const srt = parseTranscriptInput(
    `1\n00:00:00,200 --> 00:00:01,800\nفتح فيصل جواله\n\n2\n00:00:02,000 --> 00:00:03,500\nوشاف قروب الدوام`
  );
  assert.equal(srt.length, 6);
  assert.equal(srt[0].hintStartMs, 200);
  assert.equal(srt[2].hintEndMs, 1800);
  assert.equal(srt[3].hintStartMs, 2000);

  const jsonWords = parseTranscriptInput(
    JSON.stringify([{ word: 'مليون', start: 1.12, end: 1.54, speaker: 'الراوي' }])
  );
  assert.equal(jsonWords[0].hintStartMs, 1120);
  assert.equal(jsonWords[0].hintEndMs, 1540);
});

test('alignWordsToAudio produces strictly monotonic sub-second word timings inside duration', () => {
  const text =
    'نورة: والله إنك مو طبيعي! الراوي: فتح فيصل جواله وشاف قروب الدوام في الواتساب مشتعل! كل موظف يرسل رسالة صوتية.';
  const envelope = buildSyntheticEnvelope(10000, 17, 64);
  const words = alignWordsToAudio(text, 10000, envelope);
  assert.ok(words.length >= 15);
  assert.ok(words[0].startMs >= 0);
  assert.ok(words[words.length - 1].endMs <= 10000);

  for (let i = 0; i < words.length; i++) {
    assert.ok(words[i].endMs > words[i].startMs, `word ${i} endMs > startMs`);
    if (i > 0) {
      assert.ok(
        words[i].startMs >= words[i - 1].endMs,
        `word ${i} starts after previous word ends`
      );
    }
  }

  const midIdx = findActiveWordIndex(words, words[5].startMs + 20);
  assert.equal(midIdx, 5);
});

test('buildDeterministicStoryboard generates rapid multi-shot reference scenes', () => {
  const words = alignWordsToAudio(
    'نورة: والله إنك مو طبيعي! الراوي: فتح فيصل جواله وشاف قروب الدوام مشتعل! الناس في السناب يصورون حساباتهم البنكية مليون دولار! نزل الشارع ومر من عند شركة الراشد لقى مديره أبو راشد يضحك!',
    10000
  );
  const scenes = buildDeterministicStoryboard(words, [], 10000);
  assert.ok(scenes.length >= 4);
  assert.equal(scenes[0].startMs, 0);
  assert.equal(scenes[scenes.length - 1].endMs, 10000);
  const templates = scenes.map((s) => s.template);
  assert.ok(templates.includes('whatsapp_scroll') || templates.includes('bedroom_dialogue'));
});

test('generateDesktopInstallerScript produces valid scripts with desktop icon shortcuts', () => {
  const win = generateDesktopInstallerScript('windows', ['Remotion', 'FFmpeg', 'WhisperX']);
  assert.ok(win.includes('npm install'));
  assert.ok(win.includes('Law Studio.lnk'));
  assert.ok(win.includes('Remotion'));

  const unix = generateDesktopInstallerScript('unix', ['GSAP', 'FFmpeg']);
  assert.ok(unix.startsWith('#!/usr/bin/env bash'));
  assert.ok(unix.includes('LawStudio.desktop'));
  assert.ok(unix.includes('GSAP'));
});

test('parseGitHubRepoInput accepts shorthand and URLs and rejects invalid hosts', () => {
  assert.deepEqual(parseGitHubRepoInput('octocat/Hello-World'), {
    owner: 'octocat',
    repo: 'Hello-World',
  });
  assert.deepEqual(
    parseGitHubRepoInput('https://github.com/myorg/law-studio.git'),
    { owner: 'myorg', repo: 'law-studio', branch: undefined }
  );
  assert.deepEqual(
    parseGitHubRepoInput('https://github.com/myorg/law-studio/tree/develop'),
    { owner: 'myorg', repo: 'law-studio', branch: 'develop' }
  );
  assert.equal(parseGitHubRepoInput('https://example.com/foo/bar'), null);
  assert.equal(parseGitHubRepoInput('not-a-repo'), null);
});

test('computeSmartDelta classifies added, modified, deleted, and unchanged files without reinstalling unchanged deps', () => {
  const localMap = {
    'src/App.tsx': 'sha-1',
    'src/old.ts': 'sha-old',
    'src/same.ts': 'sha-same',
    'package.json': 'sha-pkg-1',
    'node_modules/pkg/index.js': 'ignore-me',
  };
  const remoteMap = {
    'src/App.tsx': 'sha-2',
    'src/new.ts': 'sha-new',
    'src/same.ts': 'sha-same',
    'package.json': 'sha-pkg-1',
  };

  const delta = computeSmartDelta(localMap, remoteMap);
  assert.equal(delta.added.length, 1);
  assert.equal(delta.added[0].path, 'src/new.ts');
  assert.equal(delta.modified.length, 1);
  assert.equal(delta.modified[0].path, 'src/App.tsx');
  assert.equal(delta.deleted.length, 1);
  assert.equal(delta.deleted[0].path, 'src/old.ts');
  assert.equal(delta.unchangedCount, 2);
  assert.equal(delta.needsDependencyInstall, false);

  const script = generateSmartUpdateScript('unix', 'myorg/law-studio', 'main', delta, true);
  assert.ok(script.includes('src/new.ts'));
  assert.ok(script.includes('src/App.tsx'));
  assert.ok(script.includes('rm -f'));
  assert.ok(script.includes('skipping full npm install'));
});

test('getAutoFallbackModels orders strongest free model first with fallbacks', () => {
  const gChain = getAutoFallbackModels('google_ai_studio', 'best_free_auto');
  assert.ok(gChain.length >= 2);
  assert.equal(gChain[0], 'gemini-helium');

  const fChain = getAutoFallbackModels('freellm_router', 'best_free_auto');
  assert.ok(fChain.length >= 2);
  assert.ok(fChain.every((m) => m.includes(':free')));
});

test('validateSafeOpenAIBaseUrl allows public HTTPS endpoints and blocks private/loopback hosts', () => {
  assert.deepEqual(validateSafeOpenAIBaseUrl('https://openrouter.ai/api/v1/'), {
    ok: true,
    url: 'https://openrouter.ai/api/v1',
  });
  assert.equal(validateSafeOpenAIBaseUrl('http://localhost:11434/v1').ok, false);
  assert.equal(validateSafeOpenAIBaseUrl('http://127.0.0.1:8080/v1').ok, false);
  assert.equal(validateSafeOpenAIBaseUrl('http://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validateSafeOpenAIBaseUrl('http://192.168.1.1/v1').ok, false);
  assert.equal(validateSafeOpenAIBaseUrl('ftp://example.com/v1').ok, false);
  assert.equal(validateSafeOpenAIBaseUrl('').ok, false);
});

test('classifyToolProbeState strictly distinguishes untested, connected, link_error, and missing', () => {
  assert.equal(
    classifyToolProbeState({ tested: false, installed: true, linked: true }),
    'untested'
  );
  assert.equal(
    classifyToolProbeState({ tested: true, installed: false, linked: false }),
    'missing'
  );
  assert.equal(
    classifyToolProbeState({ tested: true, installed: true, linked: false }),
    'link_error'
  );
  assert.equal(
    classifyToolProbeState({ tested: true, installed: true, linked: true, hasError: true }),
    'link_error'
  );
  assert.equal(
    classifyToolProbeState({ tested: true, installed: true, linked: true }),
    'connected'
  );
});

test('isSafeGitBranchName and isSafeRelativeUpdatePath reject traversal, secrets, and invalid paths', () => {
  assert.equal(isSafeGitBranchName('main'), true);
  assert.equal(isSafeGitBranchName('feature/smart-update_1'), true);
  assert.equal(isSafeGitBranchName('../secret'), false);
  assert.equal(isSafeGitBranchName('main;rm -rf /'), false);
  assert.equal(isSafeGitBranchName(''), false);

  assert.equal(isSafeRelativeUpdatePath('src/App.tsx'), true);
  assert.equal(isSafeRelativeUpdatePath('package.json'), true);
  assert.equal(isSafeRelativeUpdatePath('.env.example'), true);
  assert.equal(isSafeRelativeUpdatePath('.env'), false);
  assert.equal(isSafeRelativeUpdatePath('.env.production'), false);
  assert.equal(isSafeRelativeUpdatePath('../outside.ts'), false);
  assert.equal(isSafeRelativeUpdatePath('/etc/passwd'), false);
  assert.equal(isSafeRelativeUpdatePath('C:\\Windows\\system32\\cmd.exe'), false);
  assert.equal(isSafeRelativeUpdatePath('node_modules/pkg/index.js'), false);
  assert.equal(isSafeRelativeUpdatePath('.git/config'), false);

  const winScript = generateSmartUpdateScript(
    'windows',
    'owner/repo',
    'main',
    {
      added: [],
      modified: [{ path: 'package.json' }],
      deleted: [],
      needsDependencyInstall: true,
    },
    true
  );
  assert.ok(winScript.includes('if errorlevel 1'));
  assert.ok(winScript.includes('exit /b 1'));
});

