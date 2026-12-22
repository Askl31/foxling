import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));
const script = join(root, 'scripts/generate-quality-audio.mjs');

function audioBytes() {
  return Buffer.concat([Buffer.from('ID3'), Buffer.alloc(512, 1)]);
}

function createFixture() {
  const directory = mkdtempSync(join(tmpdir(), 'foxling-quality-audio-'));
  const audioDir = join(directory, 'public/audio');
  mkdirSync(audioDir, { recursive: true });
  writeFileSync(join(audioDir, 'manifest.json'), JSON.stringify({
    entries: [
      { slug: 'find-the-black-one-ghe', text: 'Find the black one!', kind: 'prompt-show-me' },
      { slug: 'black-black-black-6a', text: 'black, black, black!', kind: 'chant' },
      { slug: 'find-the-white-one-r48', text: 'Find the white one!', kind: 'prompt-show-me' },
      { slug: 'existing', text: 'cat', kind: 'word' },
      { slug: 'new-prompt', text: 'Show me: jump!', kind: 'prompt-show-me' },
      { slug: 'new-chant', text: 'dog, dog, dog!', kind: 'chant' },
    ],
  }));
  writeFileSync(join(audioDir, 'existing.mp3'), audioBytes());
  return directory;
}

function run(directory, args, env = {}, nodeArgs = []) {
  return spawnSync(process.execPath, [...nodeArgs, script, ...args], {
    cwd: root,
    env: { ...process.env, FOXLING_ROOT: directory, ...env },
    encoding: 'utf8',
    timeout: 10_000,
  });
}

function requestCount(path) {
  return existsSync(path) ? readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).length : 0;
}

describe('generate-quality-audio', () => {
  it('simule le lot sans clé et sans écrire de fichier', () => {
    const directory = createFixture();
    const env = { ...process.env, FOXLING_ROOT: directory };
    delete env.MISTRAL_API_KEY;

    try {
      const result = spawnSync(process.execPath, [script, '--dry-run'], {
        cwd: root,
        env,
        encoding: 'utf8',
        timeout: 10_000,
      });
      expect(result.status, result.stderr || result.stdout).toBe(0);
      expect(result.stdout).toContain('voxtral-mini-tts-3-1');
      expect(result.stdout).toContain('2 fichiers');
      expect(result.stdout).toContain('[emotion=playful][pace=slow]');
      expect(result.stdout).toContain('find-the-black-one-ghe exclu');
      expect(existsSync(join(directory, 'public/audio/new-prompt.mp3'))).toBe(false);
      expect(existsSync(join(directory, 'public/audio/report-quality.json'))).toBe(false);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('génère les MP3 simulés, écrit le rapport et ignore les fichiers déjà présents', () => {
    const directory = createFixture();
    const mock = join(directory, 'mock.mjs');
    const log = join(directory, 'requests.log');
    writeFileSync(mock, `
      import { appendFileSync } from 'node:fs';
      globalThis.fetch = async (url, options) => {
        appendFileSync(process.env.MOCK_REQUEST_LOG, 'call\\n');
        const body = JSON.parse(options.body);
        if (url !== 'https://api.mistral.ai/v1/audio/speech') throw new Error('Unexpected URL');
        if (body.model !== 'voxtral-mini-tts-3-1') throw new Error('Wrong model');
        if (body.voice_id !== 'voice_1787') throw new Error('Wrong voice');
        if (body.language !== 'en') throw new Error('Wrong language');
        if (!body.input.startsWith('[emotion=happy][pace=very-slow]')) throw new Error('Wrong tags');
        const bytes = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(512, 1)]);
        return new Response(JSON.stringify({ audio_data: bytes.toString('base64') }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      };
    `);
    const env = {
      MISTRAL_API_KEY: 'dummy',
      MISTRAL_TTS_VOICE: 'voice_1787',
      MISTRAL_TTS_EMOTION: 'happy',
      MISTRAL_TTS_PACE: 'very-slow',
      MOCK_REQUEST_LOG: log,
    };

    try {
      const first = run(directory, ['--yes'], env, ['--import', mock]);
      expect(first.status, first.stderr || first.stdout).toBe(0);
      const reportPath = join(directory, 'public/audio/report-quality.json');
      const report = JSON.parse(readFileSync(reportPath, 'utf8'));
      expect(report).toMatchObject({
        model: 'voxtral-mini-tts-3-1',
        voice: 'voice_1787',
        emotion: 'happy',
        pace: 'very-slow',
        done: 2,
        failed: 0,
        alreadyPresent: 1,
      });
      expect(report.generatedFiles).toHaveLength(2);
      expect(report.exclusions).toHaveLength(3);
      expect(report.exclusions).toEqual(expect.arrayContaining([
        expect.objectContaining({ slug: 'find-the-black-one-ghe', fallback: 'browser-speech' }),
        expect.objectContaining({ slug: 'black-black-black-6a', fallback: 'browser-speech' }),
        expect.objectContaining({ slug: 'find-the-white-one-r48', fallback: 'browser-speech' }),
      ]));
      expect(report.generatedFiles.some((file) => ['find-the-black-one-ghe', 'black-black-black-6a', 'find-the-white-one-r48'].includes(file.slug))).toBe(false);
      for (const slug of ['find-the-black-one-ghe', 'black-black-black-6a', 'find-the-white-one-r48']) {
        expect(existsSync(join(directory, `public/audio/${slug}.mp3`))).toBe(false);
      }
      for (const file of report.generatedFiles) {
        const path = join(directory, file.path);
        expect(existsSync(path)).toBe(true);
        expect(readFileSync(path).subarray(0, 3).toString('ascii')).toBe('ID3');
      }
      expect(requestCount(log)).toBe(2);

      const second = run(directory, ['--yes'], env, ['--import', mock]);
      expect(second.status, second.stderr || second.stdout).toBe(0);
      const repeated = JSON.parse(readFileSync(reportPath, 'utf8'));
      expect(repeated.done).toBe(0);
      expect(repeated.alreadyPresent).toBe(3);
      expect(requestCount(log)).toBe(2);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('ne demande jamais le slug exclu, même avec --force', () => {
    const directory = createFixture();
    const mock = join(directory, 'mock.mjs');
    const log = join(directory, 'requests.log');
    writeFileSync(mock, `
      import { appendFileSync } from 'node:fs';
      globalThis.fetch = async (url, options) => {
        const body = JSON.parse(options.body);
        appendFileSync(process.env.MOCK_REQUEST_LOG, body.input + '\\n');
        const bytes = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(512, 1)]);
        return new Response(bytes, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
      };
    `);

    try {
      const result = run(directory, ['--yes', '--force', '--limit', '1'], {
        MISTRAL_API_KEY: 'dummy',
        MOCK_REQUEST_LOG: log,
      }, ['--import', mock]);
      expect(result.status, result.stderr || result.stdout).toBe(0);
      const report = JSON.parse(readFileSync(join(directory, 'public/audio/report-quality.json'), 'utf8'));
      expect(report.requested).toBe(1);
      expect(report.generatedFiles.map((file) => file.slug)).toEqual(['existing']);
      expect(requestCount(log)).toBe(1);
      expect(readFileSync(log, 'utf8')).not.toContain('Find the black one!');
      expect(readFileSync(log, 'utf8')).not.toContain('black, black, black!');
      expect(readFileSync(log, 'utf8')).not.toContain('Find the white one!');
      for (const slug of ['find-the-black-one-ghe', 'black-black-black-6a', 'find-the-white-one-r48']) {
        expect(existsSync(join(directory, `public/audio/${slug}.mp3`))).toBe(false);
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('compte les fichiers non tentés comme différés après un guardrail 403', () => {
    const directory = createFixture();
    const manifestPath = join(directory, 'public/audio/manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    for (let index = 0; index < 4; index++) {
      manifest.entries.push({ slug: `extra-${index}`, text: `Extra ${index}`, kind: 'fixed' });
    }
    writeFileSync(manifestPath, JSON.stringify(manifest));
    const mock = join(directory, 'mock.mjs');
    const log = join(directory, 'requests.log');
    writeFileSync(mock, `
      import { appendFileSync } from 'node:fs';
      globalThis.fetch = async () => {
        appendFileSync(process.env.MOCK_REQUEST_LOG, 'call\\n');
        return new Response('guardrail_violation', { status: 403 });
      };
    `);

    try {
      const result = run(directory, ['--yes'], {
        MISTRAL_API_KEY: 'dummy',
        MOCK_REQUEST_LOG: log,
      }, ['--import', mock]);
      expect(result.status).toBe(1);
      const report = JSON.parse(readFileSync(join(directory, 'public/audio/report-quality.json'), 'utf8'));
      expect(requestCount(log)).toBe(3);
      expect(report.requested).toBe(6);
      expect(report.attempted).toBe(3);
      expect(report.failed).toBe(3);
      expect(report.deferred).toBe(3);
      expect(result.stdout).toContain('3 différés');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('arrête la génération sur une erreur 401 sans multiplier les appels', () => {
    const directory = createFixture();
    const mock = join(directory, 'mock.mjs');
    const log = join(directory, 'requests.log');
    writeFileSync(mock, `
      import { appendFileSync } from 'node:fs';
      globalThis.fetch = async () => {
        appendFileSync(process.env.MOCK_REQUEST_LOG, 'call\\n');
        return new Response('denied', { status: 401 });
      };
    `);

    try {
      const result = run(directory, ['--yes'], {
        MISTRAL_API_KEY: 'dummy',
        MOCK_REQUEST_LOG: log,
      }, ['--import', mock]);
      expect(result.status).toBe(1);
      const report = JSON.parse(readFileSync(join(directory, 'public/audio/report-quality.json'), 'utf8'));
      expect(report.done).toBe(0);
      expect(report.failed).toBeGreaterThan(0);
      expect(report.generatedFiles).toHaveLength(0);
      expect(requestCount(log)).toBeGreaterThan(0);
      expect(requestCount(log)).toBeLessThanOrEqual(2);
      expect(existsSync(join(directory, 'public/audio/new-prompt.mp3'))).toBe(false);
      expect(existsSync(join(directory, 'public/audio/new-chant.mp3'))).toBe(false);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
