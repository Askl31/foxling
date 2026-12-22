import { profileDefaults, newWordState } from '../engine/srs';
import { toISODate } from '../engine/schedule';
import type { AppState, ChildProfile, DayHistory, WordState, ChunkState, ProfileWordStates, ProfileChunkStates } from '../engine/types';

const STORAGE_KEY = 'foxling-state-v1';

type LegacyState = Omit<AppState, 'version' | 'wordStates' | 'chunkStates'> & {
  version?: number;
  wordStates?: Record<string, WordState> | AppState['wordStates'];
  chunkStates?: Record<string, ChunkState> | AppState['chunkStates'];
};

export function defaultState(): AppState {
  return {
    version: 2,
    profiles: [],
    activeProfileId: null,
    wordStates: {},
    chunkStates: {},
    customWords: [],
    history: {},
    settings: { volume: 0.9, voiceRate: 0.9, sessionLockEnabled: false },
  };
}

function isWordState(value: unknown): value is WordState {
  return Boolean(value && typeof value === 'object' && 'stage' in value && 'dueAt' in value);
}

function isChunkState(value: unknown): value is ChunkState {
  return Boolean(value && typeof value === 'object' && 'stage' in value && 'dueAt' in value);
}

export function migrateState(input: unknown): AppState {
  const base = defaultState();
  if (!input || typeof input !== 'object') return base;
  const raw = input as Partial<LegacyState>;
  const profiles = (Array.isArray(raw.profiles) ? raw.profiles : []).filter((profile): profile is ChildProfile =>
    Boolean(profile && typeof profile.id === 'string' && typeof profile.name === 'string' && (profile.age === 4 || profile.age === 6)),
  );
  const requestedActive = typeof raw.activeProfileId === 'string' ? raw.activeProfileId : null;
  const activeProfileId = profiles.some((profile) => profile.id === requestedActive)
    ? requestedActive
    : profiles[0]?.id ?? null;
  const legacyOwnerId = activeProfileId ?? profiles[0]?.id;
  const wordStates: AppState['wordStates'] = {};
  const chunkStates: AppState['chunkStates'] = {};

  if (raw.version === 1 || raw.version === undefined) {
    if (legacyOwnerId && raw.wordStates) {
      wordStates[legacyOwnerId] = { ...(raw.wordStates as Record<string, WordState>) };
    }
    if (legacyOwnerId && raw.chunkStates) {
      chunkStates[legacyOwnerId] = { ...(raw.chunkStates as Record<string, ChunkState>) };
    }
  } else {
    for (const [profileId, states] of Object.entries(raw.wordStates ?? {})) {
      if (states && typeof states === 'object' && !isWordState(states)) {
        wordStates[profileId] = { ...(states as ProfileWordStates) };
      }
    }
    for (const [profileId, states] of Object.entries(raw.chunkStates ?? {})) {
      if (states && typeof states === 'object' && !isChunkState(states)) {
        chunkStates[profileId] = { ...(states as ProfileChunkStates) };
      }
    }
  }

  const profileIds = new Set(profiles.map((profile) => profile.id));
  for (const profileId of profileIds) {
    wordStates[profileId] ??= {};
    chunkStates[profileId] ??= {};
  }
  for (const profileId of Object.keys(wordStates)) {
    if (!profileIds.has(profileId)) delete wordStates[profileId];
  }
  for (const profileId of Object.keys(chunkStates)) {
    if (!profileIds.has(profileId)) delete chunkStates[profileId];
  }

  return {
    version: 2,
    profiles,
    activeProfileId,
    wordStates,
    chunkStates,
    customWords: Array.isArray(raw.customWords) ? raw.customWords : [],
    history: raw.history && typeof raw.history === 'object' ? raw.history : {},
    settings: {
      volume: typeof raw.settings?.volume === 'number' ? raw.settings.volume : base.settings.volume,
      voiceRate: typeof raw.settings?.voiceRate === 'number' ? raw.settings.voiceRate : base.settings.voiceRate,
      sessionLockEnabled: typeof raw.settings?.sessionLockEnabled === 'boolean'
        ? raw.settings.sessionLockEnabled
        : base.settings.sessionLockEnabled,
    },
  };
}

export function parseBackup(input: unknown): AppState | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Partial<LegacyState>;
  if (!Array.isArray(raw.profiles) || !raw.wordStates || typeof raw.wordStates !== 'object' || !raw.settings) return null;
  return migrateState(input);
}

export function loadState(): AppState {
  try {
    if (typeof localStorage === 'undefined') return defaultState();
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? migrateState(JSON.parse(raw)) : defaultState();
  } catch {
    return defaultState();
  }
}

export function saveState(state: AppState): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }
}

export function wordStatesFor(state: AppState, profileId: string): ProfileWordStates {
  return state.wordStates[profileId] ?? {};
}

export function createProfile(state: AppState, name: string, age: 4 | 6, avatarColor: string, passions: string[]): AppState {
  const id = `enfant-${Date.now().toString(36)}`;
  const profile: ChildProfile = {
    id,
    name: name.trim() || (age === 4 ? 'Little one' : 'Big one'),
    ...profileDefaults(age),
    avatarColor,
    passions,
    sessionLock: true,
    createdAt: toISODate(new Date()),
  };
  const next: AppState = {
    ...state,
    profiles: [...state.profiles, profile],
    activeProfileId: state.activeProfileId ?? id,
    wordStates: { ...state.wordStates, [id]: {} },
    chunkStates: { ...state.chunkStates, [id]: {} },
    history: { ...state.history, [id]: state.history[id] ?? [] },
  };
  saveState(next);
  return next;
}

export function removeProfile(state: AppState, id: string): AppState {
  const profiles = state.profiles.filter((profile) => profile.id !== id);
  const wordStates = Object.fromEntries(Object.entries(state.wordStates).filter(([profileId]) => profileId !== id));
  const chunkStates = Object.fromEntries(Object.entries(state.chunkStates).filter(([profileId]) => profileId !== id));
  const history = Object.fromEntries(Object.entries(state.history).filter(([profileId]) => profileId !== id));
  const next: AppState = {
    ...state,
    profiles,
    activeProfileId: state.activeProfileId === id ? profiles[0]?.id ?? null : state.activeProfileId,
    wordStates,
    chunkStates,
    history,
    customWords: state.customWords.filter((word) => word.ownerId !== id),
  };
  saveState(next);
  return next;
}

export function updateProfile(state: AppState, id: string, patch: Partial<ChildProfile>): AppState {
  const next: AppState = {
    ...state,
    profiles: state.profiles.map((profile) => (profile.id === id ? { ...profile, ...patch } : profile)),
  };
  saveState(next);
  return next;
}

export function ensureWordState(state: AppState, profileId: string, wordId: string): AppState {
  const profileStates = wordStatesFor(state, profileId);
  if (profileStates[wordId]) return state;
  const next: AppState = {
    ...state,
    wordStates: {
      ...state.wordStates,
      [profileId]: { ...profileStates, [wordId]: newWordState(toISODate(new Date())) },
    },
  };
  saveState(next);
  return next;
}

export function setWordState(state: AppState, profileId: string, wordId: string, ws: WordState): AppState {
  const next: AppState = {
    ...state,
    wordStates: {
      ...state.wordStates,
      [profileId]: { ...wordStatesFor(state, profileId), [wordId]: ws },
    },
  };
  saveState(next);
  return next;
}

export function setChunkState(state: AppState, profileId: string, chunkId: string, cs: ChunkState): AppState {
  const profileStates = state.chunkStates[profileId] ?? {};
  const next: AppState = {
    ...state,
    chunkStates: { ...state.chunkStates, [profileId]: { ...profileStates, [chunkId]: cs } },
  };
  saveState(next);
  return next;
}

export function addCustomWord(state: AppState, ownerId: string, text: string, svgId: string): AppState {
  const normalized = text.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const id = `custom-${ownerId}-${normalized}`;
  const exists = state.customWords.some((word) => word.id === id && word.ownerId === ownerId);
  if (exists) return state;
  const next: AppState = {
    ...state,
    customWords: [...state.customWords, { id, text: text.trim(), svg: svgId, theme: 'custom', ownerId, kind: 'noun' }],
  };
  saveState(next);
  return next;
}

export function removeCustomWord(state: AppState, id: string): AppState {
  const next: AppState = { ...state, customWords: state.customWords.filter((word) => word.id !== id) };
  saveState(next);
  return next;
}

export function customWordsFor(state: AppState, profileId: string) {
  return state.customWords.filter((word) => word.ownerId === profileId);
}

export function appendHistory(state: AppState, profileId: string, entry: DayHistory): AppState {
  const list = state.history[profileId] ?? [];
  const next: AppState = {
    ...state,
    history: { ...state.history, [profileId]: [...list.filter((item) => item.date !== entry.date), entry] },
  };
  saveState(next);
  return next;
}
