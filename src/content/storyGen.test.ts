import { describe, it, expect } from 'vitest';
import { generateStory } from './storyGen';
import { validateStory, allowedLexicon, normalizeToken } from '../engine/lexicon';
import { newWordState } from '../engine/srs';
import { toISODate } from '../engine/schedule';
import type { AppState } from '../engine/types';
import { defaultState } from '../store/store';

const today = toISODate(new Date());

function stateWith(wordIds: string[], stage: 'Acquired' | 'D14' | 'D30'): AppState {
  const profileStates: AppState['wordStates'][string] = {};
  for (const id of wordIds) profileStates[id] = { ...newWordState(today), stage };
  return {
    ...defaultState(),
    activeProfileId: 'p1',
    wordStates: { p1: profileStates },
    chunkStates: { p1: {} },
  };
}

describe('générateur d\'histoires §8.1', () => {
  const st = stateWith(['cat', 'dog', 'duck', 'fish', 'apple', 'milk'], 'Acquired');

  it('génère une histoire dont 100 % des mots sont dans la liste blanche', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const story = generateStory({ state: st, profileId: 'p1', sessionWordIds: [], childName: 'Léa', passions: [], seed });
      const allowed = allowedLexicon(st.wordStates.p1, []);
      allowed.add('la'); allowed.add('tom');
      expect(validateStory(story, allowed)).toEqual([]);
    }
  });

  it('utilise le prénom de l\'enfant dans le texte', () => {
    const story = generateStory({ state: st, profileId: 'p1', sessionWordIds: [], childName: 'Léa', passions: [], seed: 7 });
    expect(story.pages[0].text).toContain('Léa');
  });

  it('structure répétitive avec question cliquable par page', () => {
    const story = generateStory({ state: st, profileId: 'p1', sessionWordIds: ['bird'], childName: 'Tom', passions: [], seed: 3 });
    expect(story.pages.length).toBeGreaterThanOrEqual(4);
    expect(story.pages.length).toBeLessThanOrEqual(8);
    for (const p of story.pages.slice(0, -1)) {
      expect(p.question).toBeDefined();
      expect(p.question!.choices.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('les mots de la session du jour sont autorisés dans l\'histoire', () => {
    const story = generateStory({ state: st, profileId: 'p1', sessionWordIds: ['bird', 'horse'], childName: 'Tom', passions: [], seed: 11 });
    const allowed = allowedLexicon(st.wordStates.p1, ['bird', 'horse']);
    allowed.add('tom');
    expect(validateStory(story, allowed)).toEqual([]);
  });

  it('ne contient jamais un mot non appris (ex. lion) même avec beaucoup de seeds', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const story = generateStory({ state: st, profileId: 'p1', sessionWordIds: [], childName: 'Léa', passions: [], seed });
      const allowed = allowedLexicon(st.wordStates.p1, []);
      allowed.add('la');
      const v = validateStory(story, allowed);
      expect(v).toEqual([]);
    }
  });

  it('n’ajoute pas d’article devant rain', () => {
    const rainyState = stateWith(['rain', 'sun', 'cloud'], 'Acquired');
    for (let seed = 1; seed <= 10; seed++) {
      const story = generateStory({ state: rainyState, profileId: 'p1', sessionWordIds: [], childName: 'Tom', passions: [], seed });
      expect(story.pages.map((page) => page.text).join(' ')).not.toMatch(/\b(a|an) rain\b/i);
    }
  });

  it('normalise un prénom avec tiret comme les mots du curriculum', () => {
    const story = generateStory({ state: st, profileId: 'p1', sessionWordIds: [], childName: 'Anne-Marie', passions: [], seed: 7 });
    const allowed = allowedLexicon(st.wordStates.p1, []);
    allowed.add(normalizeToken('Anne-Marie'));
    expect(story.id.startsWith('gen-fallback-')).toBe(false);
    expect(validateStory(story, allowed)).toEqual([]);
  });
});
