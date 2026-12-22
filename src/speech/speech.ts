import { playAudio, stopAudio } from './audioCache';

export interface SpeechProvider {
  speak(text: string, opts?: { rate?: number }): Promise<void>;
  stop(): void;
  isSupported(): boolean;
  recognize(opts?: { lang?: string }): Promise<string | null>;
  recognitionSupported(): boolean;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: unknown) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

const getRecognitionCtor = (): (new () => SpeechRecognitionLike) | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => SpeechRecognitionLike) | undefined;
  return ctor ?? null;
};

export class BrowserSpeechProvider implements SpeechProvider {
  private rate: number;
  private usePregen: boolean;

  constructor(defaultRate = 0.9, usePregen = true) {
    this.rate = defaultRate;
    this.usePregen = usePregen;
  }

  setRate(rate: number): void {
    this.rate = rate;
  }

  isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  speak(text: string, opts?: { rate?: number }): Promise<void> {
    this.stop();
    if (this.usePregen) {
      return playAudio(text, (t) => this.speakNative(t, opts?.rate), opts?.rate ?? 1.0);
    }
    return this.speakNative(text, opts?.rate);
  }

  private speakNative(text: string, rate?: number): Promise<void> {
    if (!this.isSupported()) return Promise.resolve();
    return new Promise((resolve) => {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.rate = rate ?? this.rate;
      utter.pitch = 1.15;
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      const voices = window.speechSynthesis.getVoices();
      const en = voices.find((v) => v.lang.startsWith('en') && /female|samantha|zira|susan/i.test(v.name))
        ?? voices.find((v) => v.lang.startsWith('en'));
      if (en) utter.voice = en;
      window.speechSynthesis.speak(utter);
    });
  }

  stop(): void {
    if (this.isSupported()) window.speechSynthesis.cancel();
    stopAudio();
  }

  recognitionSupported(): boolean {
    return getRecognitionCtor() !== null;
  }

  recognize(opts?: { lang?: string }): Promise<string | null> {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return Promise.resolve(null);
    return new Promise((resolve) => {
      const rec = new Ctor();
      rec.lang = opts?.lang ?? 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 3;
      let done = false;
      const finish = (val: string | null) => {
        if (done) return;
        done = true;
        resolve(val);
      };
      rec.onresult = (e: unknown) => {
        const ev = e as { results: ArrayLike<ArrayLike<{ transcript: string }>> };
        const best = Array.from(ev.results[0] ?? []).map((a) => a.transcript).join(' ');
        finish(best || null);
      };
      rec.onerror = () => finish(null);
      rec.onend = () => finish(null);
      try {
        rec.start();
      } catch {
        finish(null);
      }
      setTimeout(() => finish(null), 6000);
    });
  }
}

function words(value: string): string[] {
  return value.toLowerCase().replace(/[^a-z]+/g, ' ').trim().split(/\s+/).filter(Boolean);
}

function editDistance(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const saved = previous[j];
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = saved;
    }
  }
  return previous[b.length];
}

export function asrAccepts(expected: string, transcript: string | null): boolean {
  if (!transcript) return false;
  const expectedWords = words(expected);
  const transcriptWords = words(transcript);
  const expectedText = expectedWords.join(' ');
  const transcriptText = transcriptWords.join(' ');
  if (!expectedText) return true;
  if (transcriptText.includes(expectedText)) return true;

  if (expectedWords.length > 1) {
    const ignored = new Set(['i', 'you', 'my', 'your', 'the', 'a', 'an', 'down', 'up', 'around']);
    const content = expectedWords.filter((word) => !ignored.has(word));
    return content.length > 0 && content.every((word) => transcriptWords.some((candidate) =>
      candidate === word || (word.length >= 5 && editDistance(candidate, word) <= 1),
    ));
  }

  const expectedWord = expectedWords[0];
  if (expectedWord.length <= 3) return false;
  const tolerance = expectedWord.length >= 7 ? 2 : 1;
  return transcriptWords.some((candidate) =>
    Math.abs(candidate.length - expectedWord.length) <= tolerance && editDistance(candidate, expectedWord) <= tolerance,
  );
}
