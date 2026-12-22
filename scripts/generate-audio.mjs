#!/usr/bin/env node
/**
 * Génère les fichiers audio TTS (Voxtral) listés dans public/audio/manifest.json
 * et les écrit dans public/audio/<slug>.mp3. Les fichiers déjà présents sont ignorés
 * sauf avec --force. Le service worker met en cache les ressources consultées.
 *
 * La clé se lit UNIQUEMENT depuis l'environnement :
 *   MISTRAL_API_KEY=sk-... node scripts/generate-audio.mjs [--limit 50] [--force]
 *
 * La facturation dépend des textes, de la voix et des tarifs du compte : commencer avec --limit.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const KEY = process.env.MISTRAL_API_KEY;
if (!KEY) {
  console.error('❌ MISTRAL_API_KEY manquante. Lancez :');
  console.error('   MISTRAL_API_KEY=sk-... node scripts/generate-audio.mjs');
  process.exit(1);
}
const args = process.argv.slice(2);
const limit = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : Infinity;
const force = args.includes('--force');

const manifestPath = join(root, 'public/audio/manifest.json');
if (!existsSync(manifestPath)) {
  console.error('❌ public/audio/manifest.json absent — lancez d\'abord : node scripts/build-tts-manifest.mjs');
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8'));
const outDir = join(root, 'public/audio');
mkdirSync(outDir, { recursive: true });

const VOICE = process.env.MISTRAL_TTS_VOICE ?? 'voice_1786';
const MODEL = 'voxtral-mini-tts-3-0';

let done = 0, skipped = 0, failed = 0;
const todo = manifest.entries.filter((e) => force || !existsSync(join(outDir, `${e.slug}.mp3`))).slice(0, limit);
console.log(`🎙️ ${todo.length} fichiers à générer (modèle ${MODEL}, voix ${VOICE})…`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function genOneWithRetry(e, maxRetries = 3) {
  const file = join(outDir, `${e.slug}.mp3`);
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch('https://api.mistral.ai/v1/audio/speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
        body: JSON.stringify({ model: MODEL, input: e.ttsInput ?? e.text, voice_id: VOICE, response_format: 'mp3' }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = `HTTP ${res.status} ${err?.error?.message ?? ''}`.trim();
        const retryable = res.status === 429 || res.status >= 500;
        if (retryable && attempt < maxRetries) {
          const wait = 2000 * attempt + Math.floor(Math.random() * 1000);
          console.error(`  ⏳ ${e.slug}: ${msg} — retry ${attempt}/${maxRetries - 1} dans ${wait} ms`);
          await sleep(wait);
          continue;
        }
        throw new Error(msg);
      }
      const rawBuf = Buffer.from(await res.arrayBuffer());
      let buf = rawBuf;
      const str = rawBuf.slice(0, 30).toString('utf8');
      if (str.startsWith('{"audio_data"')) {
        const json = JSON.parse(rawBuf.toString('utf8'));
        if (json.audio_data) {
          buf = Buffer.from(json.audio_data, 'base64');
        }
      }
      if (buf.length < 200) throw new Error(`MP3 trop petit (${buf.length} o) — réponse invalide`);
      writeFileSync(file, buf);
      return buf.length;
    } catch (err) {
      if (attempt < maxRetries && /fetch failed|ECONNRESET|ETIMEDOUT|network/i.test(String(err.message))) {
        await sleep(2000 * attempt);
        continue;
      }
      throw err;
    }
  }
  throw new Error('échec après retries');
}

// Traitement par lot avec concurrence de 3 requêtes simultanées pour rapidité sans 429
const CONCURRENCY = 3;
let cursor = 0;
async function worker() {
  while (cursor < todo.length) {
    const idx = cursor++;
    const e = todo[idx];
    try {
      await genOneWithRetry(e);
      done++;
      if (done % 20 === 0 || done === todo.length) {
        console.log(`  … ${done}/${todo.length} terminés`);
      }
    } catch (err) {
      failed++;
      console.error(`  ❌ ${e.slug}: ${err.message}`);
    }
  }
}

await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));

const report = { generatedAt: new Date().toISOString(), model: MODEL, voice: VOICE, done, skipped, failed, total: manifest.entries.length };
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
console.log(`✅ Terminé : ${done} générés, ${skipped} déjà présents, ${failed} échecs → public/audio/`);
console.log(`   Rapport : public/audio/report.json`);
