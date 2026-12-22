import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleTtsRequest } from '../../server/ttsCore';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('API TTS optionnelle', () => {
  it('répond 204 sans clé au lieu de produire une erreur serveur', async () => {
    const response = await handleTtsRequest(new Request('http://localhost/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'cat' }),
    }), {});
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
  });

  it('refuse les méthodes autres que POST', async () => {
    const response = await handleTtsRequest(new Request('http://localhost/api/tts'), {});
    expect(response.status).toBe(405);
  });

  it('propage un refus Mistral 401 pour éviter les appels répétés', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: 'denied' } }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })));
    const response = await handleTtsRequest(new Request('http://localhost/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'cat' }),
    }), { MISTRAL_API_KEY: 'test-key' });
    expect(response.status).toBe(401);
  });
});
