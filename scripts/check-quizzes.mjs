import fs from 'node:fs';
import { wordArt, scenes, hasWordArt, COUNT_SCENES } from '../src/content/art.ts';
import { WORDS_ALL, STORIES, wordById } from '../src/content/curriculum.ts';

let errors = 0;
const fail = (message) => {
  console.error(message);
  errors++;
};

console.log('Total words in curriculum:', WORDS_ALL.length);
for (const word of WORDS_ALL) {
  if (!hasWordArt(word.id)) fail(`Missing dedicated art for word '${word.id}'`);
  if (word.svg !== wordArt(word.id)) fail(`Word '${word.id}' does not use its dedicated art`);
}

for (const [id, scene] of Object.entries(COUNT_SCENES)) {
  const svg = wordArt(id);
  const count = (svg.match(/<g transform="translate\(/g) ?? []).length;
  if (!hasWordArt(id) || count !== scene.count) fail(`Count scene '${id}' shows ${count} objects instead of ${scene.count}`);
}

const checkPage = (storyId, text, svg, question) => {
  if (!svg.startsWith('foxy:') && !hasWordArt(svg)) fail(`${storyId}: missing art '${svg}' for "${text}"`);
  if (!svg.startsWith('foxy:') && wordArt(svg) === scenes.farm && svg !== 'farm') fail(`${storyId}: '${svg}' falls back to farm`);
  if (!question) return;
  const promptMatch = question.match(/prompt:\s*'([^']+)'/);
  const choicesMatch = question.match(/choices:\s*\[([^\]]+)\]/);
  const answerIndexMatch = question.match(/answerIndex:\s*(\d+)/);
  const choices = choicesMatch ? choicesMatch[1].replace(/['\s]/g, '').split(',') : [];
  const answerIndex = answerIndexMatch ? Number(answerIndexMatch[1]) : null;
  if (!promptMatch || choices.length < 2 || answerIndex === null || answerIndex < 0 || answerIndex >= choices.length) {
    fail(`${storyId}: malformed quiz ${question}`);
    return;
  }
  for (const choice of choices) {
    const id = wordById(choice)?.id ?? choice;
    if (!hasWordArt(id)) fail(`${storyId}: missing art for choice '${choice}'`);
  }
};

const storyBankSource = fs.readFileSync('src/content/storyBank.ts', 'utf8');
const bankPages = [...storyBankSource.matchAll(/page\('([^']+)',\s*'([^']+)'(?:,\s*\{([^}]+)\})?\)/g)];
console.log('Total pages in storyBank.ts:', bankPages.length);
for (const match of bankPages) checkPage('storyBank', match[1], match[2], match[3]);
for (const story of STORIES) {
  for (const page of story.pages) {
    checkPage(story.id, page.text, page.svg, page.question ? `prompt: '${page.question.prompt}', choices: [${page.question.choices.map((choice) => `'${choice}'`).join(',')}], answerIndex: ${page.question.answerIndex}` : null);
  }
}

const generated = JSON.parse(fs.readFileSync('src/content/generated-stories.json', 'utf8'));
for (const story of generated.stories) {
  for (const page of story.pages) {
    if (page.imageHint !== 'foxy' && !hasWordArt(page.imageHint)) fail(`${story.id}: missing imageHint '${page.imageHint}'`);
    if (!page.question) continue;
    const { choices, answerIndex } = page.question;
    if (answerIndex < 0 || answerIndex >= choices.length) {
      fail(`${story.id}: answerIndex ${answerIndex} out of range`);
      continue;
    }
    const answer = choices[answerIndex];
    const answerId = wordById(answer)?.id ?? answer;
    if (page.imageHint !== 'foxy' && answerId !== page.imageHint) fail(`${story.id}: answer '${answer}' does not match image '${page.imageHint}'`);
    for (const choice of choices) {
      const id = wordById(choice)?.id ?? choice;
      if (!hasWordArt(id)) fail(`${story.id}: missing art for choice '${choice}'`);
    }
  }
}

if (errors > 0) {
  console.error(`❌ Content audit failed with ${errors} error(s)`);
  process.exitCode = 1;
} else {
  console.log(`✅ Content audit passed: ${WORDS_ALL.length} words, ${Object.keys(COUNT_SCENES).length} count scenes, ${generated.stories.length} generated stories`);
}
