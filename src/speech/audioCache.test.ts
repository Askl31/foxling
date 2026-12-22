import { afterEach, describe, expect, it, vi } from 'vitest';

class AudioMock {
  static instances = 0;
  onended: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  playbackRate = 1;
  currentTime = 0;

  constructor(public url: string) {
    AudioMock.instances++;
  }

  play(): Promise<void> {
    this.onended?.();
    return Promise.resolve();
  }

  pause(): void {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  AudioMock.instances = 0;
});

describe('repli vers la voix du navigateur', () => {
  it('ne tente pas de lire un MP3 pour un prompt exclu du manifeste', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({
      entries: [{ slug: 'black-xxx', text: 'black' }],
    }), { status: 200 }))));
    vi.stubGlobal('Audio', AudioMock);
    const fallback = vi.fn().mockResolvedValue(undefined);
    const audioCache = await import('./audioCache');

    await audioCache.playAudio('Find the black one!', fallback);

    expect(AudioMock.instances).toBe(0);
    expect(fallback).toHaveBeenCalledWith('Find the black one!');
  });
});

describe('annulation audio pendant le chargement du manifeste', () => {
  it('ne démarre ni MP3 ni voix de secours après stopAudio', async () => {
    let resolveFetch!: (response: Response) => void;
    const pendingFetch = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    vi.stubGlobal('fetch', vi.fn(() => pendingFetch));
    vi.stubGlobal('Audio', AudioMock);
    const fallback = vi.fn().mockResolvedValue(undefined);
    const audioCache = await import('./audioCache');

    const playback = audioCache.playAudio('cat', fallback);
    audioCache.stopAudio();
    resolveFetch(new Response(JSON.stringify({ entries: [{ slug: 'cat-3ti', text: 'cat' }] }), { status: 200 }));
    await playback;

    expect(AudioMock.instances).toBe(0);
    expect(fallback).not.toHaveBeenCalled();
  });

  it('bloque les appels TTS répétés après un refus 401', async () => {
    vi.stubGlobal('window', {});
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('manifest.json')) {
        return Promise.resolve(new Response(JSON.stringify({ entries: [] }), { status: 200 }));
      }
      return Promise.resolve(new Response('denied', { status: 401 }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const audioCache = await import('./audioCache');

    expect(await audioCache.fetchAndCacheAudio('first dynamic phrase')).toBeNull();
    expect(await audioCache.fetchAndCacheAudio('second dynamic phrase')).toBeNull();
    const apiCalls = fetchMock.mock.calls.filter(([input]) => String(input) === '/api/tts');
    expect(apiCalls).toHaveLength(1);
  });
});
