import { Foxy } from './Foxy';
import { playTapSound } from '../speech/sfx';
import type { AppState, ChildProfile, WordState } from '../engine/types';
import { isSessionDoneToday } from '../engine/srs';
import { toISODate } from '../engine/schedule';
import { wordStatesFor } from '../store/store';

export function Home({
  state,
  profile,
  onStart,
  onBack,
}: {
  state: AppState;
  profile: ChildProfile;
  onStart: () => void;
  onBack: () => void;
}) {
  const today = toISODate(new Date());
  const hist = state.history[profile.id] ?? [];
  const doneToday = isSessionDoneToday(hist, today);
  const lock = profile.sessionLock && state.settings.sessionLockEnabled;
  const lockedDone = doneToday && lock;
  const wordsLearned = Object.values(wordStatesFor(state, profile.id)).filter(
    (w: WordState) => w.stage === 'Acquired' || w.stage === 'D30' || w.stage === 'D14',
  ).length;

  return (
    <div className="screen home-screen">
      <button className="back-btn" onClick={() => { playTapSound(); onBack(); }} aria-label="Go back" title="Go back">
        ←
      </button>
      <Foxy mood={lockedDone ? 'sleep' : 'happy'} size={150} />
      <h1 className="hello">Hello, {profile.name}! 👋</h1>
      <p className="sub">{lockedDone ? 'Foxy is sleeping. See you tomorrow!' : doneToday ? 'Want to play again?' : 'Ready to play with Foxy?'}</p>
      <div className="stars-row" aria-label={`${wordsLearned} words learned`} title={`${wordsLearned} words learned by ${profile.name}`}>
        ⭐ {wordsLearned} words
      </div>
      <button
        className="big-btn play-btn"
        onClick={() => { playTapSound(); onStart(); }}
        disabled={lockedDone}
        title={lockedDone ? 'Come back tomorrow to play again' : 'Start a play session with Foxy'}
      >
        {lockedDone ? '🌙 See you tomorrow!' : doneToday ? '🔁 Play again' : '▶️ Play with Foxy'}
      </button>
    </div>
  );
}
