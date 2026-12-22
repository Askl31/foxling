import { describe, expect, it } from 'vitest';
import { asrAccepts, BrowserSpeechProvider } from './speech';

describe('reconnaissance vocale tolérante mais fidèle', () => {
  it('accepte le mot exact et une petite erreur de transcription', () => {
    expect(asrAccepts('cat', 'Cat!')).toBe(true);
    expect(asrAccepts('happy', 'hapy')).toBe(true);
    expect(asrAccepts('read', 'red')).toBe(true);
  });

  it('refuse les mots différents qui partagent seulement leurs deux premières lettres', () => {
    expect(asrAccepts('cat', 'car')).toBe(false);
    expect(asrAccepts('dog', 'dot')).toBe(false);
    expect(asrAccepts('sun', 'run')).toBe(false);
    expect(asrAccepts('cat', null)).toBe(false);
  });

  it('comprend les expressions sans exiger les petits mots grammaticaux', () => {
    expect(asrAccepts('brush my teeth', 'brush teeth')).toBe(true);
    expect(asrAccepts('sit down', 'sit')).toBe(true);
    expect(asrAccepts('I love you', 'love')).toBe(true);
    expect(asrAccepts('wash my hands', 'jump')).toBe(false);
  });

  it('ne plante pas hors navigateur', () => {
    expect(new BrowserSpeechProvider().recognitionSupported()).toBe(false);
  });
});
