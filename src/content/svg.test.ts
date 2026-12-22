import { describe, it, expect } from 'vitest';
import { WORDS_ALL, SONGS, STORIES, wordById } from './curriculum';
import { COUNT_SCENES, foxySVG, hasWordArt, scenes, wordArt } from './art';
import { ALL_STORIES, GENERATED_STORIES } from './generatedLoader';

describe('assets SVG — qualité et validité', () => {
  it('chaque mot a un SVG bien formé (1 racine svg, balise fermante)', () => {
    for (const word of WORDS_ALL) {
      expect(word.svg.startsWith('<svg'), word.id).toBe(true);
      expect(word.svg.includes('</svg>'), word.id).toBe(true);
      expect((word.svg.match(/<svg/g) ?? []).length, word.id).toBe(1);
    }
  });

  it('chaque mot a une illustration dédiée et des identifiants SVG non partagés', () => {
    const owners = new Map<string, string>();
    for (const word of WORDS_ALL) {
      expect(hasWordArt(word.id), word.id).toBe(true);
      expect(word.svg).toBe(wordArt(word.id));
      const ids = [...word.svg.matchAll(/id="([^"]+)"/g)].map((match) => match[1]);
      expect(ids.length, word.id).toBeGreaterThan(0);
      for (const id of ids) {
        expect(owners.has(id), `${id} partagé entre ${owners.get(id)} et ${word.id}`).toBe(false);
        owners.set(id, word.id);
      }
    }
  });

  it('Foxy existe en 5 humeurs animables et les scènes existent', () => {
    for (const mood of ['happy', 'sleep', 'point', 'surprise', 'eat'] as const) {
      const svg = foxySVG(mood);
      expect(svg.includes('</svg>')).toBe(true);
      expect(svg).toContain('foxy-tail');
      expect(svg).toContain('foxy-ears');
      expect(svg).toContain('foxy-eyes');
    }
    expect(scenes.farm.includes('</svg>')).toBe(true);
    expect(scenes.park.includes('</svg>')).toBe(true);
  });

  it('chaque scène de comptage contient exactement le nombre annoncé', () => {
    expect(Object.keys(COUNT_SCENES)).toHaveLength(10);
    for (const [id, scene] of Object.entries(COUNT_SCENES)) {
      const svg = wordArt(id);
      expect(hasWordArt(id), id).toBe(true);
      expect((svg.match(/<g transform="translate\(/g) ?? []).length, id).toBe(scene.count);
    }
  });

  it('chaque page des histoires résout une vraie image et jamais du SVG brut ou le fallback ferme', () => {
    for (const story of [...ALL_STORIES, ...STORIES]) {
      for (const page of story.pages) {
        if (page.svg.startsWith('foxy:')) continue;
        expect(page.svg.startsWith('<svg'), `${story.id}: ${page.svg.slice(0, 30)}`).toBe(false);
        expect(hasWordArt(page.svg), `${story.id}: image inconnue ${page.svg}`).toBe(true);
        expect(wordArt(page.svg)).not.toBe(scenes.farm);
      }
    }
  });

  it('chaque choix de quiz correspond à un mot ou à un texte du curriculum', () => {
    for (const story of ALL_STORIES) {
      for (const page of story.pages) {
        for (const choice of page.question?.choices ?? []) {
          const word = wordById(choice) ?? WORDS_ALL.find((candidate) => candidate.text === choice);
          expect(word, `${story.id}: choix inconnu ${choice}`).toBeDefined();
        }
      }
    }
  });

  it('les histoires générées évitent les anciens accords et identifiants non naturels', () => {
    const unnatural = /\b(a|an) (happy|sad|angry|scared|tired|hungry|clap|jump|turn|sit|stand|eat|drink|sleep|read|brush|wash|sing|play|draw|listen|thankyou|please|sorry|goodbye|hello|yes|no|love|rain|fast|slow|big|small|hot|cold)\b/i;
    for (const story of GENERATED_STORIES) {
      for (const page of story.pages) {
        expect(page.text, `${story.id}: ${page.text}`).not.toMatch(unnatural);
        expect(page.text).not.toContain('tshirt');
        expect(page.text).not.toContain('thankyou');
      }
    }
  });

  it('chaque chanson a un thème couvert par le curriculum et 4 lignes', () => {
    const themes = new Set(WORDS_ALL.map((word) => word.theme));
    for (const song of SONGS) {
      expect(song.lines.length).toBe(4);
      expect(themes.has(song.theme) || song.theme === 'politeness').toBe(true);
    }
  });

  it('le curriculum couvre les 3 niveaux du cahier des charges', () => {
    expect(WORDS_ALL.filter((word) => word.level === 1).length).toBeGreaterThanOrEqual(60);
    expect(WORDS_ALL.filter((word) => word.level === 2).length).toBeGreaterThanOrEqual(30);
    expect(WORDS_ALL.filter((word) => word.level === 3).length).toBeGreaterThanOrEqual(30);
  });
});
