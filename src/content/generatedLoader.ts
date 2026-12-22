import generated from './generated-stories.json';
import { STORY_BANK, storyBankFor, withChildName } from './storyBank';
import { allowedLexicon, normalizeToken, validateStory } from '../engine/lexicon';
import { generateStory } from './storyGen';
import type { AppState, Story } from '../engine/types';

interface GeneratedPage {
  text: string;
  imageHint: string;
  question: { prompt: string; choices: string[]; answerIndex: number } | null;
}

interface GeneratedStory {
  id: string;
  theme: string;
  title: string;
  pages: GeneratedPage[];
}

const raw = (generated as unknown as { stories: GeneratedStory[] }).stories;

function toStory(g: GeneratedStory): Story {
  return {
    id: g.id,
    theme: g.theme,
    title: g.title,
    pages: g.pages.map((p) => ({
      text: p.text,
      svg: p.imageHint === 'foxy' ? 'foxy:happy' : p.imageHint,
      question: p.question
        ? { prompt: p.question.prompt, choices: p.question.choices, answerIndex: p.question.answerIndex }
        : undefined,
    })),
  };
}

export const GENERATED_STORIES: Story[] = raw.map(toStory);
export const ALL_STORIES: Story[] = [...STORY_BANK, ...GENERATED_STORIES];

function hash(value: string): number {
  let result = 0;
  for (let i = 0; i < value.length; i++) result = (result * 31 + value.charCodeAt(i)) >>> 0;
  return result;
}

export function storyOfTheDay(profileId: string, dateISO: string): Story {
  return ALL_STORIES[hash(`${profileId}:${dateISO}`) % ALL_STORIES.length];
}

export function storyForProfile(
  state: AppState,
  profileId: string,
  dateISO: string,
  sessionWordIds: string[],
  childName: string,
  passions: string[] = [],
): Story {
  const allowed = allowedLexicon(state.wordStates[profileId] ?? {}, sessionWordIds);
  allowed.add('name');
  const normalizedName = normalizeToken(childName);
  if (normalizedName) allowed.add(normalizedName);
  const candidates = ALL_STORIES.filter((story) => validateStory(story, allowed).length === 0);
  const seed = hash(`${profileId}:${dateISO}`);
  if (candidates.length > 0) return candidates[seed % candidates.length];
  return generateStory({ state, profileId, sessionWordIds, childName, passions, seed });
}

export { storyBankFor, withChildName };
