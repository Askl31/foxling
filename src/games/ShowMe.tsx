import { useEffect, useState } from 'react';
import { WordImage, Foxy } from '../ui/Foxy';
import { AudioPrompt } from '../ui/AudioPrompt';
import { playTapSound, playSuccessSound, playTryAgainSound } from '../speech/sfx';
import type { SpeechProvider } from '../speech/speech';
import type { Word } from '../engine/types';

export interface GameProps {
  target: Word;
  options: Word[];
  speech: SpeechProvider;
  showText: boolean;
  onResult: (ok: boolean) => void;
}

export function showMePrompt(target: Word): string {
  const clean = target.text.replace(/ down| up| around/g, '');
  if (target.kind === 'verb') return `Show me: ${target.text}!`;
  if (target.kind === 'chunk') return `Listen and choose: ${target.text}`;
  if (target.kind === 'adjective' || target.kind === 'color') return `Find the ${clean} one!`;
  if (target.kind === 'number') return `Find ${clean}!`;
  return `Show me the ${clean}!`;
}

export function ShowMe({ target, options, speech, showText, onResult }: GameProps) {
  const [wrong, setWrong] = useState<string | null>(null);
  const [answered, setAnswered] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const prompt = showMePrompt(target);

  const promptSpeech = () => {
    void speech.speak(prompt);
  };

  useEffect(() => {
    promptSpeech();
  }, []);

  const pick = async (word: Word) => {
    if (answered || busy) return;
    playTapSound();

    if (word.id === target.id) {
      setAnswered(true);
      setBusy(true);
      playSuccessSound();
      if (revealed) {
        await speech.speak(target.text);
        await speech.speak('Good job!');
        setTimeout(() => onResult(false), 500);
      } else {
        await speech.speak('Yes! Well done!');
        setTimeout(() => onResult(true), 400);
      }
    } else {
      setBusy(true);
      setWrong(word.id);
      playTryAgainSound();
      await speech.speak('Hmm, try again!');
      setWrong(null);
      setRevealed(true);
      await speech.speak('Touch it!');
      setBusy(false);
    }
  };

  return (
    <div className="game-screen show-me-screen">
      <div className="game-prompt-sidebar">
        <Foxy mood={revealed ? 'point' : 'happy'} size={120} onClick={promptSpeech} interactive />
        <AudioPrompt onReplay={promptSpeech} text={prompt} showText={showText} />
      </div>
      <div className="options-grid">
        {options.map((word) => (
          <button
            key={word.id}
            className={`option-card ${wrong === word.id ? 'shake' : ''} ${answered && word.id === target.id ? 'correct' : ''} ${revealed && word.id === target.id ? 'reveal' : ''}`}
            disabled={busy || answered || (revealed && word.id !== target.id)}
            onClick={() => void pick(word)}
            aria-label={word.text}
          >
            <WordImage svg={word.svg} size={140} label={word.text} />
            {showText && <span className="word-text">{word.text}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

export async function newWordsIntro(target: Word, speech: SpeechProvider): Promise<void> {
  await speech.speak('New word!');
  await speech.speak(`${target.text}!`);
}
