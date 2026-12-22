#!/usr/bin/env node
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { TITLES, createAllowed, pageFor, parseWords, shuffle, tokenize } from './story-utils.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const countIndex = process.argv.indexOf('--count');
const count = Number(countIndex >= 0 ? process.argv[countIndex + 1] : 60);
const curriculum = readFileSync(join(root, 'src/content/curriculum.ts'), 'utf8');
const words = parseWords(curriculum);
const themes = [...new Set(words.map((word) => word.theme))].filter((theme) => theme !== 'questions');
const allowed = createAllowed(words);

function mulberry32(seed) {
  let value = seed >>> 0;
  return () => {
    value |= 0;
    value = (value + 0x6d2b79f5) | 0;
    let result = Math.imul(value ^ (value >>> 15), 1 | value);
    result = (result + Math.imul(result ^ (result >>> 7), 61 | result)) ^ result;
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function validate(story) {
  if (!story.pages || story.pages.length < 3 || story.pages.length > 8) return 'pages 3-8';
  const bad = [];
  for (const page of story.pages) {
    for (const token of tokenize(page.text)) {
      if (!allowed.has(token) && !(token.endsWith('s') && token.length > 3 && allowed.has(token.slice(0, -1)))) bad.push(token);
    }
    if (page.text.split(/\s+/).filter(Boolean).length > 8) bad.push('sentence>8');
    if (page.question) {
      const { choices, answerIndex } = page.question;
      if (!Array.isArray(choices) || choices.length < 2 || answerIndex < 0 || answerIndex >= choices.length) bad.push('question');
      if (choices[answerIndex] !== page.imageHint) bad.push('answer-image');
    }
  }
  return bad.length ? [...new Set(bad)].join(',') : null;
}

function generateOne(seed) {
  const random = mulberry32(seed);
  const theme = themes[seed % themes.length];
  const pool = words.filter((word) => word.theme === theme);
  if (pool.length < 3) throw new Error(`Not enough words for ${theme}`);
  const characters = shuffle(pool, random).slice(0, 3 + Math.floor(random() * 2));
  const name = '{name}';
  const pages = characters.map((word) => {
    const { text, prompt } = pageFor(word, name, random);
    const distractors = characters.filter((candidate) => candidate.id !== word.id).map((candidate) => candidate.id);
    const choices = shuffle([word.id, ...distractors], random).slice(0, 3);
    if (!choices.includes(word.id)) choices[0] = word.id;
    return {
      text,
      imageHint: word.id,
      question: { prompt, choices, answerIndex: choices.indexOf(word.id) },
    };
  });
  pages.push({ text: `Bye bye, ${name}!`, imageHint: 'foxy', question: null });
  return {
    id: `gen-${theme}-${seed}`,
    theme,
    title: TITLES[theme] ?? `${name} plays!`,
    pages,
  };
}

const stories = [];
for (let seed = 1; stories.length < count && seed < count * 20; seed++) {
  const story = generateOne(seed);
  const error = validate(story);
  if (error) throw new Error(`${story.id}: ${error}`);
  stories.push(story);
}
if (stories.length !== count) throw new Error(`Expected ${count} stories, got ${stories.length}`);

mkdirSync(join(root, 'src/content'), { recursive: true });
writeFileSync(
  join(root, 'src/content/generated-stories.json'),
  JSON.stringify({ generatedAt: new Date().toISOString(), generator: 'local-kind-aware-v2', count: stories.length, stories }, null, 2),
);
console.log(`✅ ${stories.length} histoires naturelles générées et validées → src/content/generated-stories.json`);
