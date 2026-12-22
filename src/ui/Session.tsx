import { useEffect, useMemo, useState } from 'react';
import { buildSession, recordResult, ensureFragile, advanceSessionStats, type SessionItem } from '../engine/sessionFlow';
import { WORDS_ALL, wordById, pickNewWords, SONGS } from '../content/curriculum';
import { storyForProfile, withChildName as withName } from '../content/generatedLoader';
import { customWordsFor, wordStatesFor } from '../store/store';
import { toISODate } from '../engine/schedule';
import { ShowMe, newWordsIntro } from '../games/ShowMe';
import { SimonSays } from '../games/SimonSays';
import { HideSeek } from '../games/HideSeek';
import { FeedFoxy } from '../games/FeedFoxy';
import { SayIt } from '../games/SayIt';
import { Karaoke } from '../games/Karaoke';
import { StoryView } from '../games/StoryView';
import { Foxy } from './Foxy';
import { appendHistory, ensureWordState, setWordState } from '../store/store';
import { playTapSound, playStarSound, playLullabySound } from '../speech/sfx';
import type { AppState, ChildProfile, Word } from '../engine/types';
import type { SpeechProvider } from '../speech/speech';

function shuffle<T>(arr: T[]): T[] {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function distractors(target: Word, count: number, pool: Word[]): Word[] {
  const sameTheme = pool.filter((word) => word.theme === target.theme && word.id !== target.id);
  const others = pool.filter((word) => word.theme !== target.theme && word.id !== target.id);
  return shuffle([...sameTheme, ...others]).slice(0, count - 1);
}

export function Session({
  state,
  profile,
  speech,
  onChange,
  onExit,
}: {
  state: AppState;
  profile: ChildProfile;
  speech: SpeechProvider;
  onChange: (s: AppState) => void;
  onExit: () => void;
}) {
  const today = toISODate(new Date());
  const [items, setItems] = useState<SessionItem[]>([]);
  const [index, setIndex] = useState(0);
  const [stats, setStats] = useState({ reviewed: 0, correct: 0, newWords: 0 });
  const [phase, setPhase] = useState<'open' | 'intro' | 'play' | 'end'>('open');
  const [introNew, setIntroNew] = useState<Word | null>(null);
  const [introIndex, setIntroIndex] = useState(-1);
  const startedAt = useMemo(() => Date.now(), []);
  const customs = customWordsFor(state, profile.id);
  const pool = [...WORDS_ALL, ...customs] as typeof WORDS_ALL;
  const profileWordStates = wordStatesFor(state, profile.id);
  const current = items[index];

  useEffect(() => {
    void speech.speak("Hello, hello! Let's play with Foxy!");
    return () => speech.stop();
  }, [speech]);

  useEffect(() => {
    if (phase !== 'end') return;
    const lullabyTimer = setTimeout(() => playLullabySound(), 700);
    const voiceTimer = setTimeout(() => void speech.speak('Foxy is going to sleep now. See you soon!'), 1500);
    return () => {
      clearTimeout(lullabyTimer);
      clearTimeout(voiceTimer);
    };
  }, [phase, speech]);

  useEffect(() => {
    const dueWords = Object.entries(profileWordStates)
      .filter(([, wordState]) => wordState.dueAt <= today)
      .map(([id, wordState]) => ({ id, state: wordState }));
    const knownIds = new Set(Object.keys(profileWordStates));
    const candidates = pool.filter((word) => !knownIds.has(word.id)).map((word) => word.id);
    const newWordIds = pickNewWords(candidates, [], profile.maxNewWords, pool);
    const fragile = ensureFragile(state, profile.id, today);
    setItems(buildSession({ dueWords, newWordIds, fragileWordId: fragile, todayISO: today }));
  }, []);

  useEffect(() => {
    if (phase !== 'play' || current?.kind !== 'new' || !current.wordId || introIndex === index) return;
    const word = wordById(current.wordId, customs);
    if (!word) return;
    setIntroNew(word);
    setIntroIndex(index);
    setPhase('intro');
    void newWordsIntro(word, speech);
  }, [phase, index, items, introIndex, speech]);

  const finishItem = (ok: boolean, item: SessionItem) => {
    let next = state;
    if (item.wordId) {
      next = ensureWordState(next, profile.id, item.wordId);
      const wordState = wordStatesFor(next, profile.id)[item.wordId];
      const updated = recordResult(wordState, ok ? 'success' : 'failure', item.format as never, today);
      next = setWordState(next, profile.id, item.wordId, updated);
    }
    onChange(next);

    const nextStats = advanceSessionStats(stats, item, ok);
    setStats(nextStats);

    const nextIndex = index + 1;
    if (nextIndex >= items.length) {
      const durationSec = Math.round((Date.now() - startedAt) / 1000);
      onChange(appendHistory(next, profile.id, {
        date: today,
        wordsReviewed: nextStats.reviewed,
        correct: nextStats.correct,
        newWords: nextStats.newWords,
        durationSec,
      }));
      playStarSound();
      setPhase('end');
    } else {
      setIndex(nextIndex);
      setPhase('play');
    }
  };

  if (phase === 'open') {
    return (
      <div className="screen center">
        <Foxy mood="happy" size={160} />
        <h2 className="instruction big">🎵 Hello, hello! 🎵</h2>
        <p className="sub">Let's play with Foxy!</p>
        <button className="big-btn" onClick={() => {
          playTapSound();
          void speech.speak("Let's go!");
          setPhase('play');
        }}>▶️ Let's go!</button>
      </div>
    );
  }

  if (phase === 'intro' && introNew) {
    return (
      <div className="screen center">
        <Foxy mood="point" size={140} onClick={() => void speech.speak(`${introNew.text}!`)} interactive />
        <h2 className="instruction">New word!</h2>
        <button className="option-card big-card" onClick={() => {
          playTapSound();
          void speech.speak(`${introNew.text}!`);
        }}>
          <span dangerouslySetInnerHTML={{ __html: introNew.svg }} className="word-art" style={{ width: 160, height: 160 }} />
          {profile.showWrittenWords && <span className="word-text">{introNew.text}</span>}
        </button>
        <button className="big-btn" onClick={() => {
          playTapSound();
          speech.stop();
          setPhase('play');
          setIntroNew(null);
        }}>👍 Got it!</button>
      </div>
    );
  }

  if (phase === 'end') {
    const stickers = Math.min(5, 1 + stats.correct);
    return (
      <div className="screen center session-end-screen session-end-night">
        <div className="night-stars-backdrop" aria-hidden="true">
          <span className="star-twinkle s1">✨</span>
          <span className="star-twinkle s2">⭐</span>
          <span className="star-twinkle s3">✨</span>
          <span className="star-twinkle s4">🌙</span>
        </div>
        <Foxy mood="sleep" size={160} />
        <h2 className="instruction">Well done, {profile.name}! 🌟</h2>
        <div className="sticker-row" aria-label={`${stickers} stickers`}>
          {Array.from({ length: stickers }).map((_, i) => (
            <span key={i} className="sticker" style={{ animationDelay: `${i * 0.15}s` }}>⭐</span>
          ))}
        </div>
        <p className="sub bedtime-sub">Foxy is sleeping now. See you tomorrow! 💤</p>
        <button className="big-btn bedtime-btn" onClick={() => { playTapSound(); onExit(); }}>
          🌙 Good night, Foxy!
        </button>
      </div>
    );
  }

  if (!current) {
    return <div className="screen center"><Foxy mood="happy" /><button className="big-btn" onClick={onExit}>🏠 Home</button></div>;
  }

  if (phase === 'play' && current.kind === 'new' && introIndex !== index) {
    return <div className="screen center"><Foxy mood="happy" size={140} /><p className="sub">New word!</p></div>;
  }

  if (current.kind === 'story') {
    const sessionWordIds = items.flatMap((item) => item.wordId ? [item.wordId] : []);
    const story = withName(storyForProfile(state, profile.id, today, sessionWordIds, profile.name, profile.passions), profile.name);
    return <StoryView story={story} speech={speech} childName={profile.name} onDone={() => finishItem(true, current)} showText={profile.showWrittenWords} />;
  }

  const word = current.wordId ? wordById(current.wordId, customs) : undefined;
  if (!word) {
    return <div className="screen center"><Foxy mood="happy" /><button className="big-btn" onClick={onExit}>🏠 Home</button></div>;
  }

  const isNew = current.kind === 'new' || profileWordStates[current.wordId ?? '']?.stage === 'New';
  const nChoices = isNew ? 2 : 3;
  const options = shuffle([word, ...distractors(word, nChoices, pool)]);
  const gameProps = { target: word, options, speech, showText: profile.showWrittenWords, onResult: (ok: boolean) => finishItem(ok, current) };
  const isFood = word.edible === true && (current.format === 'show-me' || current.format === 'feed-foxy');

  let game;
  switch (true) {
    case isFood:
      game = <FeedFoxy {...gameProps} />;
      break;
    case current.format === 'simon-says' && word.kind === 'verb':
      game = <SimonSays {...gameProps} />;
      break;
    case current.format === 'hide-seek':
      game = <HideSeek {...gameProps} />;
      break;
    case current.format === 'say-it':
      game = <SayIt {...gameProps} />;
      break;
    case current.format === 'karaoke': {
      const song = SONGS.find((candidate) =>
        candidate.theme === word.theme && candidate.lines.some((line) => line.toLowerCase().includes(word.text.toLowerCase())),
      );
      game = <Karaoke {...gameProps} song={song} />;
      break;
    }
    default:
      game = <ShowMe {...gameProps} />;
  }

  return (
    <div className="session-wrap">
      <div className="session-header">
        <Foxy mood="happy" size={54} />
        <div className="progress-dots" aria-label={`Step ${index + 1} of ${items.length}`}>
          {items.map((item, i) => (
            <span key={i} className={`dot ${i < index ? 'done' : ''} ${i === index ? 'current' : ''}`} />
          ))}
        </div>
      </div>
      {game}
    </div>
  );
}
