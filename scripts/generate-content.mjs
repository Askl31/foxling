#!/usr/bin/env node
/**
 * Génération de contenu EN AMONT (jamais pendant l'usage par les enfants).
 *
 * Usage :
 *   MISTRAL_API_KEY=... node scripts/generate-content.mjs stories --out src/content/generated-stories.json
 *   MISTRAL_API_KEY=... node scripts/generate-content.mjs stories --count 40 --themes farm,food,colors
 *   MISTRAL_API_KEY=... node scripts/generate-content.mjs audio --out public/audio   (TTS Voxtral)
 *
 * Garde-fous :
 *  - la clé est lue UNIQUEMENT depuis l'environnement (jamais écrite dans un fichier du dépôt) ;
 *  - chaque histoire générée est validée contre la liste blanche du curriculum avant écriture ;
 *  - en cas de lexique invalide, on régénère (max 3 tentatives) puis on échoue proprement.
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { TITLES, createAllowed, pageFor, parseOptions, parseWords, shuffle } from './story-utils.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const KEY = process.env.MISTRAL_API_KEY;
if (!KEY) {
  console.error('❌ MISTRAL_API_KEY manquante dans l\'environnement.');
  process.exit(1);
}

const curriculum = readFileSync(join(root, 'src/content/curriculum.ts'), 'utf-8');
const words = parseWords(curriculum);
const wordIds = words.map((word) => word.id);
const wordById = new Map(words.map((word) => [word.id, word]));
const ALLOWED_BASE = createAllowed(words);

const SYSTEM = `You write interactive stories for children aged 4-6 learning English. Rules: only use words from the allowed list; 4-6 pages; max 6 words per sentence; present simple; repetitive Brown-Bear structure; use the child name twice; each page but the last ends with a question (2-3 choices, one correct); imageHint from the allowed image list. Output STRICT JSON: {"title":string,"pages":[{"text":string,"imageHint":string,"question":{"prompt":string,"choices":string[],"answerIndex":number}|null}]}`;

function validateStoryJSON(raw, name) {
  let data;
  try { data = JSON.parse(raw); } catch { return { error: 'JSON invalide' }; }
  if (!data.pages || !Array.isArray(data.pages) || data.pages.length < 3 || data.pages.length > 8) return { error: 'nombre de pages invalide' };
  const bad = [];
  for (const p of data.pages) {
    if (typeof p.text !== 'string') return { error: 'page sans texte' };
    for (const tok of p.text.toLowerCase().replace(/[^a-z'\s-]/g, ' ').split(/\s+/).filter(Boolean)) {
      const t = tok.replace(/'/g, '');
      if (!ALLOWED_BASE.has(t) && t !== name.toLowerCase() && !(t.endsWith('s') && ALLOWED_BASE.has(t.slice(0, -1)))) bad.push(t);
    }
    const n = p.text.split(/\s+/).filter(Boolean).length;
    if (n > 8) bad.push(`phrase trop longue (${n} mots)`);
  }
  if (bad.length) return { error: `lexique hors liste: ${[...new Set(bad)].join(', ')}` };
  return { story: data };
}

/**
 * Mode hybride robuste : le LLM ne rédige PAS l'histoire, il choisit uniquement
 * 3-4 "acteurs" (ids) et un ordre parmi la liste blanche fournie. L'assemblage
 * des pages (phrases <= 6 mots, structure répétitive, questions) est fait
 * localement avec des templates garantis conformes — zéro dérive lexicale.
 */
async function genOne(theme, name, passions, attempt) {
  const themeWords = wordIds.filter((id) => themeOf(id) === theme);
  const pool = themeWords.length >= 3 ? themeWords : wordIds.filter((id) => ['farm', 'food', 'nature', 'toys', 'wild', 'home', 'colors'].includes(themeOf(id)));
  const passionWords = pool.filter((id) => passions.some((pa) => id.includes(pa) || themeOf(id).includes(pa)));
  const actors = passionWords.length >= 3 ? passionWords : pool;

  const res = await fetch('https://api.mistral.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
    body: JSON.stringify({
      model: 'mistral-small-latest',
      messages: [
        { role: 'system', content: `Pick 3 to 4 items from the CANDIDATES list and return STRICT JSON only: {"actors": string[]}. No commentary.` },
        { role: 'user', content: `CANDIDATES: ${actors.join(', ')}\nChild passions: ${passions.join(', ') || 'none'}\nTheme: ${theme}\nJSON only.` },
      ],
      temperature: 0,
      max_tokens: 120,
      response_format: { type: 'json_object' },
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const msg = `HTTP ${res.status} ${err?.error?.message ?? ''}`.trim();
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      return genOne(theme, name, passions, attempt + 1);
    }
    throw new Error(msg);
  }
  const data = await res.json();
  const raw = data.choices[0]?.message?.content ?? '{}';
  let picked;
  try { picked = JSON.parse(raw); } catch { picked = null; }
  const validActors = Array.isArray(picked?.actors)
    ? [...new Set(picked.actors.map(String))].filter((id) => wordById.has(id))
    : [];
  const chars = validActors.slice(0, 4);
  if (chars.length < 3) {
    if (attempt < 3) return genOne(theme, name, passions, attempt + 1);
    throw new Error('LLM: acteurs invalides');
  }
  const pages = chars.map((id) => {
    const word = words.find((candidate) => candidate.id === id);
    if (!word) throw new Error(`Mot inconnu: ${id}`);
    const { text, prompt } = pageFor(word, name, Math.random);
    const distractors = chars.filter((candidate) => candidate !== id);
    const choices = shuffle([id, ...distractors], Math.random).slice(0, 3);
    if (!choices.includes(id)) choices[0] = id;
    return {
      text,
      imageHint: id,
      question: { prompt, choices, answerIndex: choices.indexOf(id) },
    };
  });
  pages.push({ text: `Bye bye, ${name}!`, imageHint: 'foxy', question: null });
  const title = (TITLES[theme] ?? '{name} plays!').split('{name}').join(name);
  const story = { id: `llm-${theme}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`, theme, title, pages };
  const v = validateStoryJSON(JSON.stringify({ pages: story.pages }), name);
  if (v.error) throw new Error(v.error);
  return story;
}

function themeOf(id) {
  return wordById.get(id)?.theme ?? '';
}

async function main() {
  const [, , cmd, ...rest] = process.argv;
  const opt = parseOptions(rest);
  if (cmd === 'stories') {
    const count = Number(opt.count ?? 20);
    if (!Number.isInteger(count) || count < 1 || count > 100 || typeof opt.count === 'boolean') {
      throw new Error('--count doit être un entier entre 1 et 100');
    }
    const themes = String(opt.themes ?? 'farm,colors,numbers,body,actions,food,family,home,toys,nature,politeness,emotions,vehicles,wild').split(',').map((theme) => theme.trim()).filter(Boolean);
    if (!themes.length || typeof opt.themes === 'boolean') throw new Error('--themes attend au moins un thème');
    const name = String(opt.name ?? 'Foxy').trim() || 'Foxy';
    const passions = String(opt.passions ?? '').split(',').map((passion) => passion.trim()).filter(Boolean);
    if (typeof opt.out === 'boolean') throw new Error('--out attend un chemin');
    const out = resolve(root, String(opt.out ?? 'src/content/generated-stories.json'));
    const stories = [];
    for (let i = 0; i < count; i++) {
      const theme = themes[i % themes.length];
      process.stdout.write(`[${i + 1}/${count}] thème=${theme}… `);
      try {
        const s = await genOne(theme, name, passions, 0);
        stories.push({ id: s.id, theme, title: s.title, pages: s.pages });
        console.log('✅');
      } catch (e) {
        console.log(`⚠️ ${e.message}`);
      }
    }
    mkdirSync(dirname(out), { recursive: true });
    // FUSION : conserve les histoires existantes du fichier (banque locale + LLM précédents)
    let existing = [];
    try {
      const cur = JSON.parse(readFileSync(out, 'utf-8'));
      existing = Array.isArray(cur.stories) ? cur.stories : (Array.isArray(cur) ? cur : []);
    } catch { /* fichier absent ou invalide */ }
    const ids = new Set(existing.map((x) => x.id));
    const merged = [...existing, ...stories.filter((x) => !ids.has(x.id))];
    writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), model: 'mistral-small-latest', count: merged.length, stories: merged }, null, 2));
    console.log(`\n✅ ${stories.length}/${count} nouvelles histoires validées ; total fichier: ${merged.length} → ${out}`);
  } else if (cmd === 'audio') {
    console.log('Génération audio (TTS Voxtral) : à lancer avec --out public/audio et une liste de textes.');
    console.log('Exemple : MISTRAL_API_KEY=... node scripts/generate-content.mjs audio --out public/audio --texts "cat,dog,duck"');
    const texts = String(opt.texts ?? '').split(',').map((text) => text.trim()).filter(Boolean);
    if (typeof opt.out === 'boolean') throw new Error('--out attend un chemin');
    const outDir = resolve(root, String(opt.out ?? 'public/audio'));
    if (!texts.length || typeof opt.texts === 'boolean') { console.error('❌ --texts vide'); process.exit(1); }
    mkdirSync(outDir, { recursive: true });
    for (const t of texts) {
      const res = await fetch('https://api.mistral.ai/v1/audio/speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
        body: JSON.stringify({ model: 'voxtral-mini-tts-3-0', input: t, voice_id: 'gb_jane_neutral', response_format: 'mp3' }),
      });
      if (!res.ok) { console.error(`❌ ${t}: HTTP ${res.status}`); continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      writeFileSync(join(outDir, `${t.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.mp3`), buf);
      console.log(`✅ ${t} → ${buf.length} octets`);
    }
  } else {
    console.log('Usage: node scripts/generate-content.mjs stories|audio [--count N] [--themes a,b] [--name X] [--passions a,b] [--out chemin] [--texts "a,b"]');
  }
}

main().catch((e) => { console.error('❌', e.message); process.exit(1); });
