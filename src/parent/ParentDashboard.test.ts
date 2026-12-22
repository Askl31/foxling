import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MistralPanel } from './ParentDashboard';
import { createProfile, defaultState } from '../store/store';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MistralPanel', () => {
  it('offers story generation without a dev key and lets the parent choose either profile', () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });
    const withLea = createProfile(defaultState(), 'Léa', 4, '#ffd8a8', []);
    const state = createProfile(withLea, 'Noé', 6, '#c7f0db', []);

    const html = renderToStaticMarkup(createElement(MistralPanel, {
      state,
      profileId: state.profiles[0]?.id,
    }));

    expect(html).toContain('Générer une histoire pour Léa');
    expect(html).toContain('Profil pour l’histoire');
    expect(html).toContain(`value="${state.profiles[0]?.id}"`);
    expect(html).toContain(`value="${state.profiles[1]?.id}"`);
    expect(html).toContain('Noé');
    expect(html).not.toContain('Clé dev active');
  });
});
