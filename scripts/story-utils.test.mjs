import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { pageFor, parseOptions, parseWords } from './story-utils.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

describe('content generator utilities', () => {
  it('extracts every curriculum word with either quote style', () => {
    const curriculum = readFileSync(join(root, 'src/content/curriculum.ts'), 'utf8');
    const words = parseWords(curriculum);

    expect(words).toHaveLength(152);
    expect(new Set(words.map((word) => word.id)).size).toBe(152);
    expect(words.find((word) => word.id === 'whatsThis')).toMatchObject({
      text: "What's this?",
      theme: 'questions',
      kind: 'chunk',
    });
    expect(words.find((word) => word.id === 'whosThis')).toMatchObject({
      text: "Who's this?",
      theme: 'questions',
      kind: 'chunk',
    });
  });

  it('uses natural punctuation and no article before rain', () => {
    expect(pageFor({ id: 'rain', text: 'rain', theme: 'nature', kind: 'noun' }, 'Foxy', () => 0.9).text).toBe('Foxy sees rain.');
    expect(pageFor({ id: 'whatsThis', text: "What's this?", theme: 'questions', kind: 'chunk' }, 'Foxy', () => 0.5)).toEqual({
      text: "What's this?",
      prompt: 'What do you say?',
    });
  });

  it('parses option values instead of treating them as flags', () => {
    expect(parseOptions([
      '--count', '1',
      '--themes', 'farm,food',
      '--name', 'Foxy',
      '--out', '/tmp/stories.json',
      '--passions=cat,dog',
      '--dry-run',
    ])).toEqual({
      count: '1',
      themes: 'farm,food',
      name: 'Foxy',
      out: '/tmp/stories.json',
      passions: 'cat,dog',
      'dry-run': true,
    });
  });

  it('honors an isolated CLI output and builds a story from valid unique actors', () => {
    const directory = mkdtempSync(join(tmpdir(), 'foxling-generator-'));
    const output = join(directory, 'stories.json');
    const generator = join(root, 'scripts/generate-content.mjs');
    const repositoryStories = join(root, 'src/content/generated-stories.json');
    const before = readFileSync(repositoryStories);
    const evaluation = `
      process.env.MISTRAL_API_KEY = 'dummy';
      globalThis.fetch = async (url, options) => {
        if (url !== 'https://api.mistral.ai/v1/chat/completions') throw new Error('Unexpected URL');
        const body = JSON.parse(options.body);
        if (!body.messages[1].content.includes('Theme: farm')) throw new Error('Theme option ignored');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [{ message: { content: JSON.stringify({ actors: ['cat', 'dog', 'duck', 'cat', 'the'] }) } }],
          }),
        };
      };
      process.argv = [process.execPath, ${JSON.stringify(generator)}, 'stories', '--count', '1', '--themes', 'farm', '--name', 'Foxy', '--out', ${JSON.stringify(output)}];
      await import(${JSON.stringify(pathToFileURL(generator).href)});
    `;

    try {
      const runGenerator = () => spawnSync(process.execPath, ['--input-type=module', '--eval', evaluation], {
        cwd: root,
        env: { ...process.env, MISTRAL_API_KEY: 'dummy' },
        encoding: 'utf8',
        timeout: 10_000,
      });
      const firstRun = runGenerator();
      expect(firstRun.status, firstRun.stderr || firstRun.stdout).toBe(0);
      expect(readFileSync(repositoryStories).equals(before)).toBe(true);

      const data = JSON.parse(readFileSync(output, 'utf8'));
      expect(data.count).toBe(1);
      expect(data.stories).toHaveLength(1);
      expect(data.stories[0].id).toMatch(/^llm-farm-\d+-\d+$/);
      expect(data.stories[0]).toMatchObject({
        theme: 'farm',
        title: 'Foxy at the farm',
      });
      expect(data.stories[0].pages).toHaveLength(4);
      expect(data.stories[0].pages.map((page) => page.imageHint)).toEqual(['cat', 'dog', 'duck', 'foxy']);
      expect(data.stories[0].pages.at(-1).text).toBe('Bye bye, Foxy!');

      const secondRun = runGenerator();
      expect(secondRun.status, secondRun.stderr || secondRun.stdout).toBe(0);
      const merged = JSON.parse(readFileSync(output, 'utf8'));
      expect(merged.count).toBe(2);
      expect(merged.stories).toHaveLength(2);
      expect(new Set(merged.stories.map((story) => story.id)).size).toBe(2);
      expect(readFileSync(repositoryStories).equals(before)).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
