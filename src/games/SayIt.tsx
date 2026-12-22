import { useEffect, useRef, useState } from 'react';
import { Foxy, WordImage } from '../ui/Foxy';
import { AudioPrompt } from '../ui/AudioPrompt';
import { asrAccepts } from '../speech/speech';
import { playTapSound, playSuccessSound, playTryAgainSound } from '../speech/sfx';
import type { GameProps } from './ShowMe';

export function SayIt({ target, speech, showText, onResult }: GameProps) {
  const [listening, setListening] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [fallbackReady, setFallbackReady] = useState(false);
  const fired = useRef(false);
  const clean = target.text;

  const promptSpeech = async () => {
    await speech.speak('Say it with me!');
    await speech.speak(clean);
  };

  useEffect(() => {
    void promptSpeech();
  }, []);

  const complete = async (message: string) => {
    if (fired.current) return;
    fired.current = true;
    setListening(false);
    setFallbackReady(false);
    setAccepted(true);
    playSuccessSound();
    await speech.speak(message);
    setTimeout(() => onResult(true), 400);
  };

  const listen = async () => {
    if (fired.current || listening) return;
    playTapSound();
    if (!speech.recognitionSupported()) {
      setFallbackReady(true);
      await promptSpeech();
      return;
    }
    setListening(true);
    const transcript = await speech.recognize({ lang: 'en-US' });
    setListening(false);
    if (fired.current) return;
    if (asrAccepts(clean, transcript)) {
      await complete('Wow! Amazing!');
    } else {
      playTryAgainSound();
      await speech.speak('Again! You can do it!');
    }
  };

  return (
    <div className="game-screen say-it-screen">
      <div className="game-prompt-sidebar">
        <Foxy mood={accepted ? 'happy' : listening ? 'surprise' : 'happy'} size={140} onClick={() => void promptSpeech()} interactive />
        <AudioPrompt onReplay={() => void promptSpeech()} text={`Say: "${clean}"`} showText={showText} />
      </div>
      <div className="say-it-body">
        <WordImage svg={target.svg} size={140} label={target.text} />
        {showText && <p className="instruction big">{clean}</p>}
        {fallbackReady && !accepted ? (
          <button className="big-btn" onClick={() => void complete('I heard you! Well done!')}>
            ✅ I said it!
          </button>
        ) : (
          <button
            className={`big-btn mic-btn ${listening ? 'listening' : ''}`}
            onClick={() => void listen()}
            disabled={listening || accepted}
            aria-label={listening ? 'Foxy is listening' : 'Start speaking'}
          >
            {listening ? '👂 Foxy is listening…' : '🎤 Say it!'}
          </button>
        )}
      </div>
    </div>
  );
}
