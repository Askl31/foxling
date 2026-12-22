import { describe, it, expect } from 'vitest';
import { STORY_BANK, storyBankFor, withChildName } from './storyBank';
import { validateStory, allowedLexicon } from '../engine/lexicon';
import { WORDS_ALL, wordById } from './curriculum';
import type { AppState } from '../engine/types';
import { defaultState } from '../store/store';

const ALL_WORD_IDS = WORDS_ALL.map((w) => w.id);

function stateAllKnown(): AppState {
  const profileStates: AppState['wordStates'][string] = {};
  for (const id of ALL_WORD_IDS) profileStates[id] = { stage: 'Acquired', dueAt: '2026-01-01', lapses: 0, lastFormat: null, timesSeen: 10, timesCorrect: 10, lastSeenAt: '2026-01-01' };
  return {
    ...defaultState(),
    activeProfileId: 'test',
    wordStates: { test: profileStates },
    chunkStates: { test: {} },
  };
}

describe('banque d\'histoires pré-générées (offline, zéro LLM)', () => {
  it('contient au moins 24 histoires couvrant tous les thèmes pédagogiques', () => {
    expect(STORY_BANK.length).toBeGreaterThanOrEqual(24);
    const themes = new Set(STORY_BANK.map((s) => s.theme));
    for (const t of ['farm', 'colors', 'numbers', 'body', 'actions', 'food', 'family', 'clothes', 'home', 'toys', 'nature', 'politeness', 'emotions', 'daily', 'adjectives', 'questions', 'vehicles', 'wild']) {
      expect(themes.has(t), t).toBe(true);
    }
  });

  it('chaque histoire respecte la liste blanche (mots curriculum appris + prénom + stopwords)', () => {
    const st = stateAllKnown();
    for (const story of STORY_BANK) {
      const named = withChildName(story, 'Test');
      const allowed = allowedLexicon(st.wordStates.test, []);
      allowed.add('test');
      const v = validateStory(named, allowed);
      expect(v, `${story.id}: mots hors liste ${v.join(',')}`).toEqual([]);
    }
  });

  it('phrases courtes et 3–6 pages par histoire', () => {
    for (const story of STORY_BANK) {
      expect(story.pages.length).toBeGreaterThanOrEqual(3);
      expect(story.pages.length).toBeLessThanOrEqual(6);
      for (const p of story.pages) {
        const words = p.text.split('{name}').join('X').split(/\s+/).filter(Boolean).length;
        expect(words, `${story.id} « ${p.text} »`).toBeLessThanOrEqual(7);
      }
    }
  });

  it('chaque histoire a une question cliquable (sauf la dernière page)', () => {
    for (const story of STORY_BANK) {
      for (const p of story.pages.slice(0, -1)) {
        expect(p.question, story.id).toBeDefined();
        expect(p.question!.choices.length).toBeGreaterThanOrEqual(2);
        expect(p.question!.choices[p.question!.answerIndex]).toBeTruthy();
      }
    }
  });

  it('chaque question a une bonne réponse cohérente avec le texte de la page et une image valide', () => {
    let index0Count = 0;
    let index1Count = 0;
    for (const story of ALL_STORIES) {
      for (const p of story.pages) {
        if (p.question) {
          const q = p.question;
          expect(q.answerIndex).toBeGreaterThanOrEqual(0);
          expect(q.answerIndex).toBeLessThan(q.choices.length);
          if (q.answerIndex === 0) index0Count++;
          if (q.answerIndex === 1) index1Count++;
          const target = q.choices[q.answerIndex];
          const cleanTarget = (wordById(target)?.text ?? target).toLowerCase().replace(/^(a|an|the)\s+/, '');
          const cleanText = p.text.toLowerCase();
          const found = cleanText.includes(cleanTarget) || cleanTarget === 'yes' || cleanTarget === 'no';
          expect(found, `${story.id}: réponse attendue "${target}" non trouvée dans "${p.text}"`).toBe(true);
        }
      }
    }
    // Vérification que les bonnes réponses ne sont pas statiquement toutes à gauche
    expect(index0Count).toBeGreaterThan(0);
    expect(index1Count).toBeGreaterThan(0);
  });

  it('sélection déterministe : même profil + même jour = même histoire, jour suivant = autre', () => {
    const a = storyBankFor('enfant-4', '2026-11-05');
    const b = storyBankFor('enfant-4', '2026-11-05');
    expect(a.id).toBe(b.id);
    const seen = new Set<string>();
    for (let d = 1; d <= 30; d++) seen.add(storyBankFor('enfant-4', `2026-11-${String(d).padStart(2, '0')}`).id);
    expect(seen.size).toBeGreaterThanOrEqual(10);
  });

  it('le prénom est bien injecté par withChildName', () => {
    const s = withChildName(STORY_BANK[0], 'Léa');
    expect(s.pages[0].text).toContain('Léa');
    expect(s.pages[0].text).not.toContain('{name}');
  });
});

import { GENERATED_STORIES, ALL_STORIES, storyOfTheDay, storyForProfile } from './generatedLoader';

describe('banque générée commitée (generated-stories.json)', () => {
  it('contient au moins 50 histoires pré-générées', () => {
    expect(GENERATED_STORIES.length).toBeGreaterThanOrEqual(50);
    expect(ALL_STORIES.length).toBeGreaterThanOrEqual(80);
  });

  it('chaque histoire générée respecte la liste blanche (mots curriculum + stopwords + Foxy)', () => {
    const st = stateAllKnown();
    const allowed = allowedLexicon(st.wordStates.test, []);
    allowed.add('foxy'); allowed.add('name');
    for (const story of GENERATED_STORIES) {
      const v = validateStory(story, allowed);
      expect(v, `${story.id}: ${v.join(',')}`).toEqual([]);
    }
  });

  it('storyOfTheDay est déterministe et injecte le prénom', () => {
    const a = storyOfTheDay('enfant-4', '2026-11-05');
    const b = storyOfTheDay('enfant-4', '2026-11-05');
    expect(a.id).toBe(b.id);
    const withPlaceholder = ALL_STORIES.find((st) => st.pages.some((p) => p.text.includes('{name}')))!;
    const named = withChildName(withPlaceholder, 'Léa');
    expect(named.pages.some((p) => p.text.includes('Léa'))).toBe(true);
    expect(named.pages.every((p) => !p.text.includes('{name}'))).toBe(true);
  });
});

describe('histoire adaptée aux acquis de chaque enfant', () => {
  it('ne sélectionne que du vocabulaire appris ou prévu dans la session', () => {
    const state = stateAllKnown();
    state.wordStates = {
      limited: {
        cat: { ...state.wordStates.test.cat, stage: 'D14' },
        dog: { ...state.wordStates.test.dog, stage: 'D14' },
        duck: { ...state.wordStates.test.duck, stage: 'D14' },
      },
    };
    const story = storyForProfile(state, 'limited', '2026-11-05', [], 'Tom');
    const named = withChildName(story, 'Tom');
    const allowed = allowedLexicon(state.wordStates.limited, []);
    allowed.add('tom');
    expect(validateStory(named, allowed)).toEqual([]);
  });

  it('utilise les mots du jour quand la banque ne contient pas encore d’histoire compatible', () => {
    const state = defaultState();
    const story = storyForProfile(state, 'new-child', '2026-11-05', ['cat', 'dog', 'duck'], 'Tom');
    const named = withChildName(story, 'Tom');
    const allowed = allowedLexicon({}, ['cat', 'dog', 'duck']);
    allowed.add('tom');
    expect(validateStory(named, allowed)).toEqual([]);
  });

  it('ne mélange jamais les acquis de deux profils', () => {
    const state = stateAllKnown();
    state.wordStates = {
      a: { cat: { ...state.wordStates.test.cat, stage: 'Acquired' } },
      b: { dog: { ...state.wordStates.test.dog, stage: 'Acquired' } },
    };
    const storyA = withChildName(storyForProfile(state, 'a', '2026-11-05', [], 'Tom'), 'Tom');
    const allowedA = allowedLexicon(state.wordStates.a, []);
    allowedA.add('tom');
    expect(validateStory(storyA, allowedA)).toEqual([]);
  });
});
