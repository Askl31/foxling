#!/usr/bin/env node
/**
 * Construit le manifeste TTS complet (public/audio/manifest.json) :
 *  - chaque mot du curriculum (texte isolé)
 *  - prompts des jeux : « Show me the X! », « Where is the X? Find it! », « Simon says: X! », « Feed Foxy the X! »
 *  - chaque ligne de chanson
 *  - toutes les répliques fixes de Foxy (encouragements, consignes, erreurs, rituels)
 *
 * Résultat : conserve les entrées existantes et ajoute les consignes actuelles.
 * Les MP3 manquants sont à générer avec scripts/generate-audio.mjs.
 *
 * Usage : node scripts/build-tts-manifest.mjs [--dry-run] [--out chemin]
 */
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { parseOptions, parseWords } from './story-utils.mjs';
import { isTtsExcluded, TTS_EXCLUSIONS } from './tts-exclusions.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export function slugify(text) {
  const base = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return `${base}-${(h % 46656).toString(36)}`;
}

const curriculum = readFileSync(join(root, 'src/content/curriculum.ts'), 'utf-8');
const words = parseWords(curriculum);

const songsBlock = curriculum.slice(curriculum.indexOf('export const SONGS'));
const songEntries = [...songsBlock.matchAll(/id: '([^']+)',[\s\S]*?theme: '([^']+)',[\s\S]*?lines: \[([\s\S]*?)\],/g)].map((m) => ({
  id: m[1],
  theme: m[2],
  lines: [...m[3].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((l) => l[1].replace(/\\'/g, "'")),
}));

const FIXED_PHRASES = [
  "Hello, hello! Let's play with Foxy!",
  "Ready to play with Foxy?",
  "Yes! Well done!",
  "Wow! Amazing!",
  "Hmm, try again!",
  "Good job!",
  "Here it is!",
  "Where is it? Find it!",
  "Foxy is hungry! Feed Foxy!",
  "Sing with me!",
  "Say it with me!",
  "I heard you! Well done!",
  "Watch Foxy!",
  "New word!",
  "Got it!",
  "Let's go!",
  "Well done!",
  "Foxy is going to sleep now. See you soon!",
  "Good night! Foxy is sleeping now.",
  "Good night! See you tomorrow!",
  "Time to sleep! Sweet dreams!",
  "Bye bye!",
  "Touch it!",
  "No, no! Try again!",
  "Done!",
  "Yum yum! Thank you!",
  "Great job!",
  "You found it!",
  "You sing so well!",
  "Again! You can do it!",
  "Let's look together! Watch Foxy!",
  "This one! Touch it!",
];

const entries = [];
const seenSlugs = new Set();
const currentManifestPath = join(root, 'public/audio/manifest.json');
let currentManifest = { entries: [], voice: 'voxtral-mini-tts-3-0' };
try {
  currentManifest = JSON.parse(readFileSync(currentManifestPath, 'utf-8'));
} catch {
  currentManifest = { entries: [], voice: 'voxtral-mini-tts-3-0' };
}
for (const entry of currentManifest.entries ?? []) {
  if (typeof entry.slug !== 'string' || typeof entry.text !== 'string' || isTtsExcluded(entry.slug) || seenSlugs.has(entry.slug)) continue;
  seenSlugs.add(entry.slug);
  entries.push(entry);
}

function getTtsInput(text) {
  // Contourne les faux positifs de modération Mistral AI (HTTP 403 sur "black", "white", "daddy" isolés)
  if (text === 'Show me the black!') return 'Show me the color black!';
  if (text === 'Where is the black? Find it!') return 'Where is the color black? Find it!';
  if (text === 'Simon says: black!') return 'Simon says: touch the color black!';
  if (text === 'Show me the white!') return 'Show me the color white!';
  if (text === 'Simon says: white!') return 'Simon says: touch the color white!';
  if (text === 'Show me the daddy!') return 'Show me daddy!';
  return text;
}

function addEntry(text, kind) {
  const slug = slugify(text);
  if (isTtsExcluded(slug)) return;
  if (!seenSlugs.has(slug)) {
    seenSlugs.add(slug);
    const ttsInput = getTtsInput(text);
    const entry = { slug, text, kind };
    if (ttsInput !== text) entry.ttsInput = ttsInput;
    entries.push(entry);
  }
}

const clean = (t) => t.replace(/ down| up| around/g, '');

function showMePrompt(word) {
  const c = clean(word.text);
  if (word.kind === 'verb') return `Show me: ${word.text}!`;
  if (word.kind === 'chunk') return `Listen and choose: ${word.text}`;
  if (word.kind === 'adjective' || word.kind === 'color') return `Find the ${c} one!`;
  if (word.kind === 'number') return `Find ${c}!`;
  return `Show me the ${c}!`;
}

function hideSeekPrompt(word) {
  const c = clean(word.text);
  if (word.kind === 'verb') return `Find: ${word.text}!`;
  if (word.kind === 'chunk') return `Listen and find: ${word.text}`;
  if (word.kind === 'adjective' || word.kind === 'color') return `Where is the ${c} one? Find it!`;
  if (word.kind === 'number') return `Where is ${c}? Find it!`;
  return `Where is the ${c}? Find it!`;
}

function feedFoxyPrompt(word) {
  const c = clean(word.text);
  return ['milk', 'water', 'juice'].includes(word.id) ? `Give Foxy the ${c}!` : `Feed Foxy the ${c}!`;
}

for (const w of words) {
  const c = clean(w.text);
  addEntry(w.text, 'word');
  addEntry(`Show me the ${c}!`, 'prompt-show-me');
  addEntry(`Where is the ${c}? Find it!`, 'prompt-hide-seek');
  addEntry(`Simon says: ${w.text}!`, 'prompt-simon-says');
  addEntry(`Feed Foxy the ${c}!`, 'prompt-feed-foxy');
  addEntry(showMePrompt(w), 'prompt-show-me');
  addEntry(hideSeekPrompt(w), 'prompt-hide-seek');
  addEntry(feedFoxyPrompt(w), 'prompt-feed-foxy');
  const hasSong = songEntries.some((song) => song.theme === w.theme && song.lines.some((line) => line.toLowerCase().includes(w.text.toLowerCase())));
  if (!hasSong) addEntry(`${w.text}, ${w.text}, ${w.text}!`, 'chant');
}

for (const s of songEntries) {
  s.lines.forEach((line) => {
    addEntry(line, 'song');
  });
}

for (const f of FIXED_PHRASES) {
  addEntry(f, 'fixed');
}

const options = parseOptions(process.argv.slice(2));
if (typeof options.out === 'boolean') throw new Error('--out attend un chemin');
const out = resolve(root, String(options.out ?? 'public/audio/manifest.json'));
const missing = entries.filter((entry) => !existsSync(join(root, 'public/audio', `${entry.slug}.mp3`)));
const manifest = { generatedAt: new Date().toISOString(), voice: currentManifest.voice ?? 'voxtral-mini-tts-3-0', count: entries.length, entries, exclusions: TTS_EXCLUSIONS };
if (options['dry-run'] !== true) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(manifest, null, 2));
}
console.log(`✅ ${entries.length} entrées TTS (${entries.length - missing.length} MP3 présents, ${missing.length} à générer)${options['dry-run'] === true ? ' — simulation' : ` → ${out}`}`);
console.log(`   mots=${words.length}, chansons=${songEntries.length}, phrases fixes=${FIXED_PHRASES.length}`);
for (const exclusion of TTS_EXCLUSIONS) {
  console.log(`⏭️ ${exclusion.slug} exclu du manifeste : ${exclusion.reason} Repli : voix du navigateur.`);
}
