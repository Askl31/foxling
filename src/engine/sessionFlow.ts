import { buildSession, recordResult, formatForStage, MAX_REVIEW_PER_SESSION, type SessionItem } from './srs';
import type { AppState } from './types';

export { buildSession, recordResult, formatForStage, MAX_REVIEW_PER_SESSION };
export type { SessionItem };

export interface SessionStats {
  reviewed: number;
  correct: number;
  newWords: number;
}

export function advanceSessionStats(stats: SessionStats, item: SessionItem, ok: boolean): SessionStats {
  const isReview = item.kind === 'review' || item.kind === 'intra';
  return {
    reviewed: stats.reviewed + (isReview ? 1 : 0),
    correct: stats.correct + (ok && isReview ? 1 : 0),
    newWords: stats.newWords + (item.kind === 'new' ? 1 : 0),
  };
}

/**
 * Mot le plus fragile de la session précédente (§5.3 : révision intra-session).
 */
export function ensureFragile(state: AppState, profileId: string, todayISO: string): string | null {
  const hist = (state.history[profileId] ?? []).filter((h) => h.date < todayISO).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!hist) return null;
  const entries = Object.entries(state.wordStates[profileId] ?? {})
    .filter(([, ws]) => ws.dueAt <= todayISO && (ws.lapses > 0 || ws.stage === 'New' || ws.stage === 'D1'))
    .sort((a, b) => b[1].lapses - a[1].lapses || a[1].dueAt.localeCompare(b[1].dueAt));
  return entries[0]?.[0] ?? null;
}
