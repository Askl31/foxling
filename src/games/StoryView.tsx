import { useCallback, useEffect, useRef, useState } from 'react';
import { Foxy, WordImage } from '../ui/Foxy';
import { hasWordArt, wordArt } from '../content/art';
import { wordById } from '../content/curriculum';
import { AudioPrompt } from '../ui/AudioPrompt';
import { playTapSound, playSuccessSound, playTryAgainSound } from '../speech/sfx';
import type { SpeechProvider } from '../speech/speech';
import { fetchAndCacheAudio } from '../speech/audioCache';
import type { Story } from '../engine/types';

function resolveArt(svg: string): string {
  if (svg.startsWith('<svg')) return svg;
  return hasWordArt(svg) ? wordArt(svg) : wordArt('whatsThis');
}

export function StoryView({
  story,
  speech,
  childName,
  onDone,
  showText,
}: {
  story: Story;
  speech: SpeechProvider;
  childName: string;
  onDone: () => void;
  showText: boolean;
}) {
  const [page, setPage] = useState(0);
  const [answered, setAnswered] = useState(false);
  const [wrongIdx, setWrongIdx] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const requestRef = useRef(0);
  const wrongTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const p = story.pages[page];
  const displayText = p.text.replace(/Foxy/g, childName);

  const releaseAudio = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const readQuestion = useCallback(() => {
    requestRef.current++;
    releaseAudio();
    if (p.question) void speech.speak(p.question.prompt);
  }, [p.question, releaseAudio, speech]);

  const readPage = useCallback(async () => {
    const request = ++requestRef.current;
    releaseAudio();
    speech.stop();
    const url = await fetchAndCacheAudio(displayText);
    if (request !== requestRef.current) return;
    const fallback = async () => {
      await speech.speak(displayText);
      if (request === requestRef.current) readQuestion();
    };
    if (!url) {
      await fallback();
      return;
    }
    if (url.startsWith('blob:')) objectUrlRef.current = url;
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.playbackRate = 0.95;
    audio.onended = () => {
      if (audioRef.current === audio) audioRef.current = null;
      if (objectUrlRef.current === url) {
        URL.revokeObjectURL(url);
        objectUrlRef.current = null;
      }
      if (request === requestRef.current) readQuestion();
    };
    try {
      await audio.play();
    } catch {
      if (request === requestRef.current) await fallback();
    }
  }, [displayText, readQuestion, releaseAudio, speech]);

  useEffect(() => {
    setAnswered(false);
    setWrongIdx(null);
    void readPage();
    return () => {
      requestRef.current++;
      if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
      releaseAudio();
      speech.stop();
    };
  }, [page, readPage, releaseAudio, speech]);

  const answer = (i: number) => {
    if (!p.question || answered) return;
    playTapSound();
    if (i === p.question.answerIndex) {
      setAnswered(true);
      playSuccessSound();
      void speech.speak('Yes! Well done!');
    } else {
      setWrongIdx(i);
      playTryAgainSound();
      void speech.speak('Hmm, try again!');
      if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = setTimeout(() => setWrongIdx(null), 900);
    }
  };

  const next = () => {
    if (p.question && !answered) return;
    playTapSound();
    if (page < story.pages.length - 1) setPage(page + 1);
    else onDone();
  };

  return (
    <div className="screen story-screen">
      <div className="story-progress-bar">
        <span className="story-progress">{page + 1} / {story.pages.length}</span>
        <AudioPrompt onReplay={() => void readPage()} label="Listen to story page again" buttonText="Story" />
      </div>
      <div className="story-art-wrap">
        {p.svg.startsWith('foxy:') ? (
          <Foxy mood={p.svg.split(':')[1] as 'happy'} size={150} onClick={() => void readPage()} interactive />
        ) : (
          <div onClick={() => void readPage()} className="story-art-interactive" role="button" tabIndex={0} aria-label="Listen to page" onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              void readPage();
            }
          }}>
            <WordImage svg={resolveArt(p.svg)} size={170} />
          </div>
        )}
      </div>
      {showText && <p className="story-text">{displayText}</p>}
      {p.question && (
        <div className="story-question">
          {showText && <p className="instruction">{p.question.prompt}</p>}
          <AudioPrompt onReplay={readQuestion} label="Listen to the question" text={p.question.prompt} showText={false} buttonText="Question" />
          <div className="options-grid">
            {p.question.choices.map((choice, i) => {
              const word = wordById(choice);
              const label = word?.text ?? choice;
              return (
                <button
                  key={choice}
                  className={`option-card small ${wrongIdx === i ? 'shake' : ''} ${answered && i === p.question!.answerIndex ? 'correct' : ''}`}
                  onClick={() => answer(i)}
                  aria-label={label}
                >
                  <WordImage svg={word?.svg ?? wordArt('whatsThis')} size={90} label={label} />
                  {showText && <span className="word-text">{label}</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <button
        className="big-btn"
        onClick={next}
        disabled={Boolean(p.question) && !answered}
        title={p.question && !answered ? 'Answer the question to continue' : undefined}
      >
        {page < story.pages.length - 1 ? '➡️ Next' : '⭐ Finish'}
      </button>
    </div>
  );
}
