import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));

describe('TTS manifest generator', () => {
  it('preserves existing entries and adds current kind-aware prompts in an isolated output', () => {
    const directory = mkdtempSync(join(tmpdir(), 'foxling-tts-manifest-'));
    const output = join(directory, 'manifest.json');
    const script = join(root, 'scripts/build-tts-manifest.mjs');
    const repositoryManifest = join(root, 'public/audio/manifest.json');
    const before = readFileSync(repositoryManifest);
    const current = JSON.parse(before.toString('utf8'));

    try {
      const result = spawnSync(process.execPath, [script, '--out', output], {
        cwd: root,
        encoding: 'utf8',
        timeout: 10_000,
      });
      expect(result.status, result.stderr || result.stdout).toBe(0);
      expect(readFileSync(repositoryManifest).equals(before)).toBe(true);

      const generated = JSON.parse(readFileSync(output, 'utf8'));
      expect(generated.entries.slice(0, current.entries.length)).toEqual(current.entries);
      expect(generated.count).toBe(generated.entries.length);
      expect(generated.count).toBeGreaterThan(current.count);

      const byText = new Map(generated.entries.map((entry) => [entry.text, entry]));
      const expected = [
        ['Show me: jump!', 'prompt-show-me'],
        ['Find: jump!', 'prompt-hide-seek'],
        ['Listen and choose: What\'s this?', 'prompt-show-me'],
        ['Listen and find: What\'s this?', 'prompt-hide-seek'],
        ['Find the big one!', 'prompt-show-me'],
        ['Where is the big one? Find it!', 'prompt-hide-seek'],
        ['Find the red one!', 'prompt-show-me'],
        ['Find one!', 'prompt-show-me'],
        ['Where is one? Find it!', 'prompt-hide-seek'],
        ['Give Foxy the milk!', 'prompt-feed-foxy'],
        ['dog, dog, dog!', 'chant'],
        ['Show me the cat!', 'prompt-show-me'],
        ['Where is the cat? Find it!', 'prompt-hide-seek'],
      ];
      for (const [text, kind] of expected) {
        expect(byText.get(text), text).toMatchObject({ kind });
      }
      expect(byText.has('cat, cat, cat!')).toBe(false);
      expect(byText.has('Find the black one!')).toBe(false);
      expect(byText.has('black, black, black!')).toBe(false);
      expect(byText.has('Find the white one!')).toBe(false);
      expect(generated.entries.some((entry) => ['find-the-black-one-ghe', 'black-black-black-6a', 'find-the-white-one-r48'].includes(entry.slug))).toBe(false);
      expect(generated.exclusions).toHaveLength(3);
      expect(generated.exclusions).toEqual(expect.arrayContaining([
        expect.objectContaining({ slug: 'find-the-black-one-ghe', fallback: 'browser-speech' }),
        expect.objectContaining({ slug: 'black-black-black-6a', fallback: 'browser-speech' }),
        expect.objectContaining({ slug: 'find-the-white-one-r48', fallback: 'browser-speech' }),
      ]));
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
