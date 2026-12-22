import { describe, expect, it } from 'vitest';
import { newWordState } from '../engine/srs';
import type { AppState, ChildProfile } from '../engine/types';
import {
  addCustomWord,
  defaultState,
  ensureWordState,
  migrateState,
  parseBackup,
  removeProfile,
  setWordState,
  wordStatesFor,
} from './store';

function profile(id: string): ChildProfile {
  return {
    id,
    name: id,
    age: 4,
    avatarColor: '#ff8c42',
    passions: [],
    sessionTargetMin: 5,
    maxNewWords: 3,
    showWrittenWords: false,
    sessionLock: true,
    createdAt: '2026-01-01',
  };
}

function twoProfileState(): AppState {
  return {
    ...defaultState(),
    profiles: [profile('a'), profile('b')],
    activeProfileId: 'a',
    wordStates: { a: {}, b: {} },
    chunkStates: { a: {}, b: {} },
    history: { a: [], b: [] },
  };
}

describe('progression locale par enfant', () => {
  it('migre les anciennes données vers le profil actif sans les dupliquer', () => {
    const legacy = {
      ...twoProfileState(),
      version: 1,
      activeProfileId: 'b',
      wordStates: { cat: { ...newWordState('2026-01-01'), stage: 'D1' } },
      chunkStates: {},
    };
    const migrated = migrateState(legacy);
    expect(migrated.version).toBe(2);
    expect(wordStatesFor(migrated, 'b').cat.stage).toBe('D1');
    expect(wordStatesFor(migrated, 'a').cat).toBeUndefined();
  });

  it('isole les mots vus et les stades entre deux profils', () => {
    let state = twoProfileState();
    state = ensureWordState(state, 'a', 'cat');
    state = setWordState(state, 'a', 'cat', { ...newWordState('2026-01-01'), stage: 'D3' });
    state = ensureWordState(state, 'b', 'dog');
    expect(wordStatesFor(state, 'a').cat.stage).toBe('D3');
    expect(wordStatesFor(state, 'a').dog).toBeUndefined();
    expect(wordStatesFor(state, 'b').dog.stage).toBe('New');
    expect(wordStatesFor(state, 'b').cat).toBeUndefined();
  });

  it('supprime toutes les données du profil et active le profil restant', () => {
    let state = twoProfileState();
    state = ensureWordState(state, 'a', 'cat');
    state = ensureWordState(state, 'b', 'dog');
    state = addCustomWord(state, 'a', 'Medor', 'dog');
    state = {
      ...state,
      history: {
        a: [{ date: '2026-01-01', wordsReviewed: 1, correct: 1, newWords: 1, durationSec: 60 }],
        b: [],
      },
    };
    const next = removeProfile(state, 'a');
    expect(next.activeProfileId).toBe('b');
    expect(next.profiles.map((item) => item.id)).toEqual(['b']);
    expect(next.wordStates.a).toBeUndefined();
    expect(next.history.a).toBeUndefined();
    expect(next.customWords).toEqual([]);
    expect(wordStatesFor(next, 'b').dog.stage).toBe('New');
  });

  it('autorise le même mot personnalisé pour deux enfants avec des identifiants distincts', () => {
    let state = twoProfileState();
    state = addCustomWord(state, 'a', 'Medor', 'dog');
    state = addCustomWord(state, 'b', 'Medor', 'dog');
    expect(state.customWords).toHaveLength(2);
    expect(state.customWords[0].id).not.toBe(state.customWords[1].id);
  });

  it('valide et migre une sauvegarde, puis rejette un fichier invalide', () => {
    const backup = { ...twoProfileState(), version: 1, wordStates: {}, chunkStates: {} };
    expect(parseBackup(backup)?.version).toBe(2);
    expect(parseBackup({ profiles: [] })).toBeNull();
    expect(parseBackup(null)).toBeNull();
  });
});
