import { allowedLexicon, validateStory, storyWordCount, normalizeToken } from '../engine/lexicon';
import { wordArt } from './art';
import { wordById, WORDS_ALL } from './curriculum';
import type { AppState, Story, StoryPage, Word } from '../engine/types';

interface GenParams {
  state: AppState;
  profileId: string;
  sessionWordIds: string[];
  childName: string;
  passions: string[];
  seed?: number;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NO_ARTICLE = new Set([
  'hair', 'teeth', 'feet', 'eyes', 'ears', 'arms', 'hands', 'legs',
  'water', 'milk', 'bread', 'cheese', 'juice', 'blocks', 'shoes', 'socks', 'rain',
]);

function artNoun(word: Word): string {
  if (NO_ARTICLE.has(word.id)) return word.text;
  return `${/^[aeiou]/i.test(word.text) ? 'an' : 'a'} ${word.text}`;
}

function fallbackStory(params: GenParams): Story {
  return {
    id: `gen-fallback-${params.seed ?? Date.now()}`,
    theme: 'farm',
    title: `Hi, ${params.childName}!`,
    pages: [
      { text: `Hi, ${params.childName}!`, svg: 'hello' },
      { text: `Bye bye, ${params.childName}!`, svg: 'foxy:happy' },
    ],
  };
}

export function generateStory(params: GenParams, attempt = 0): Story {
  if (attempt > 12) return fallbackStory(params);
  const { state, sessionWordIds, childName, passions } = params;
  const allowed = allowedLexicon(state.wordStates[params.profileId] ?? {}, sessionWordIds);
  const nameNorm = normalizeToken(childName);
  if (nameNorm) allowed.add(nameNorm);

  const pool = WORDS_ALL.filter((word) =>
    allowed.has(word.id) && word.kind === 'noun' && !word.text.includes(' ') && word.theme !== 'politeness',
  );
  if (pool.length < 2) return fallbackStory(params);
  const passionWords = pool.filter((word) => passions.some((passion) => word.id.includes(passion) || word.theme.includes(passion)));
  const actors = passionWords.length >= 2 ? passionWords : pool;
  const rand = mulberry32((params.seed ?? Date.now()) + attempt * 7919);

  const pickN = (n: number): typeof actors => {
    const chosen: typeof actors = [];
    const copy = [...actors];
    while (chosen.length < Math.min(n, copy.length) && copy.length) {
      const i = Math.floor(rand() * copy.length);
      chosen.push(copy.splice(i, 1)[0]);
    }
    return chosen;
  };

  const characters = pickN(3 + Math.floor(rand() * 2));
  if (characters.length < 2) return fallbackStory(params);
  const pages: StoryPage[] = [];
  characters.forEach((character, i) => {
    const next = characters[(i + 1) % characters.length];
    const distractor1 = next.id;
    const distractor2 = characters[(i + 2) % characters.length]?.id ?? actors.find((word) => word.id !== character.id && word.id !== next.id)?.id ?? character.id;
    const rawChoices = [character.id, distractor1, distractor2].filter((value, index, arr) => arr.indexOf(value) === index).slice(0, 3);
    const shuffledChoices = [...rawChoices].sort(() => rand() - 0.5);
    const answerIndex = shuffledChoices.indexOf(character.id);
    const text = character.theme === 'food'
      ? `${childName} likes ${artNoun(character)}.`
      : `${childName} sees ${artNoun(character)}.`;
    pages.push({
      text,
      svg: character.id,
      question: {
        prompt: character.theme === 'food' ? 'What do you like?' : 'What do you see?',
        choices: shuffledChoices,
        answerIndex,
      },
    });
  });
  pages.push({ text: `Bye bye, ${childName}!`, svg: 'foxy:happy' });

  const story: Story = {
    id: `gen-${params.seed ?? Date.now()}-${attempt}`,
    theme: characters[0]?.theme ?? 'farm',
    title: `${childName} plays!`,
    pages,
  };
  const violations = validateStory(story, allowed);
  if (violations.length > 0) return generateStory(params, attempt + 1);
  return story;
}

export function storyForSession(state: AppState, profileId: string, sessionWordIds: string[], childName: string, passions: string[]): Story {
  const fromSeed = generateStory({ state, profileId, sessionWordIds, childName, passions, seed: Math.floor(Math.random() * 1e9) });
  if (storyWordCount(fromSeed) >= 40 && fromSeed.pages.length <= 8) return fromSeed;
  return fromSeed;
}

export { wordArt, wordById };
