import { describe, expect, it } from 'vitest';
import { newWordState } from './srs';
import { advanceSessionStats, ensureFragile } from './sessionFlow';
import { defaultState } from '../store/store';
import type { AppState, ChildProfile } from './types';

const profile: ChildProfile = {
  id: 'a',
  name: 'A',
  age: 4,
  avatarColor: '#ff8c42',
  passions: [],
  sessionTargetMin: 5,
  maxNewWords: 3,
  showWrittenWords: false,
  sessionLock: true,
  createdAt: '2026-01-01',
};

describe('statistiques et révision fragile de session', () => {
  it('compte les reviews, intra-reviews et nouveaux mots sans valeur obsolète', () => {
    const initial = { reviewed: 2, correct: 1, newWords: 1 };
    const afterReview = advanceSessionStats(initial, { kind: 'review', wordId: 'cat', format: 'show-me' }, true);
    expect(afterReview).toEqual({ reviewed: 3, correct: 2, newWords: 1 });
    const afterIntra = advanceSessionStats(afterReview, { kind: 'intra', wordId: 'dog', format: 'show-me', intra: true }, false);
    expect(afterIntra).toEqual({ reviewed: 4, correct: 2, newWords: 1 });
    const afterNew = advanceSessionStats(afterIntra, { kind: 'new', wordId: 'sun', format: 'show-me' }, true);
    expect(afterNew).toEqual({ reviewed: 4, correct: 2, newWords: 2 });
  });

  it('cherche le mot fragile uniquement dans le profil demandé', () => {
    const state: AppState = {
      ...defaultState(),
      profiles: [profile],
      activeProfileId: 'a',
      wordStates: {
        a: { dog: { ...newWordState('2026-01-01'), stage: 'D1', dueAt: '2026-01-02', lapses: 1 } },
        b: { cat: { ...newWordState('2026-01-01'), stage: 'New', dueAt: '2026-01-02', lapses: 9 } },
      },
      history: {
        a: [{ date: '2026-01-01', wordsReviewed: 1, correct: 0, newWords: 1, durationSec: 60 }],
        b: [],
      },
    };
    expect(ensureFragile(state, 'a', '2026-01-02')).toBe('dog');
    expect(ensureFragile(state, 'b', '2026-01-02')).toBeNull();
  });
});
