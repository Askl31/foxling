#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isTtsExcluded, TTS_EXCLUSIONS } from './tts-exclusions.mjs';

const root = process.env.FOXLING_ROOT ?? fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const force = args.includes('--force');
if (!dryRun && !args.includes('--yes')) throw new Error('Ajoutez --yes pour autoriser les appels payants, ou utilisez --dry-run.');

const limitIndex = args.indexOf('--limit');
const limit = limitIndex === -1 ? Number.POSITIVE_INFINITY : Number(args[limitIndex + 1]);
if (limit !== Number.POSITIVE_INFINITY && (!Number.isInteger(limit) || limit < 1)) throw new Error('--limit attend un entier positif.');

const model = process.env.MISTRAL_TTS_MODEL ?? 'voxtral-mini-tts-3-1';
const voice = process.env.MISTRAL_TTS_VOICE ?? 'voice_1786';
const emotion = process.env.MISTRAL_TTS_EMOTION ?? 'playful';
const pace = process.env.MISTRAL_TTS_PACE ?? 'slow';
const emotions = new Set(['amused', 'angry', 'anxious', 'apologetic', 'assertive', 'bored', 'calm', 'confident', 'confused', 'curious', 'determined', 'disappointed', 'disgusted', 'excited', 'frustrated', 'happy', 'playful', 'proud', 'reflective', 'resigned', 'sad', 'sarcastic', 'skeptical', 'somber', 'surprised', 'tense', 'tired', 'urgent', 'wistful']);
const paces = new Set(['very-slow', 'slow', 'moderate', 'fast', 'very-fast']);
if (emotion && !emotions.has(emotion)) throw new Error(`Émotion inconnue: ${emotion}`);
if (pace && !paces.has(pace)) throw new Error(`Rythme inconnu: ${pace}`);
const prefix = `${emotion ? `[emotion=${emotion}]` : ''}${pace ? `[pace=${pace}]` : ''}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const manifestPath = join(root, 'public/audio/manifest.json');
  if (!existsSync(manifestPath)) throw new Error('Manifeste absent : lancez d’abord node scripts/build-tts-manifest.mjs');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (!Array.isArray(manifest.entries)) throw new Error('Manifeste audio invalide.');
  const outputDir = dirname(manifestPath);
  const entries = manifest.entries.filter((entry) => !isTtsExcluded(entry.slug));
  for (const exclusion of TTS_EXCLUSIONS) {
    console.log(`⏭️ ${exclusion.slug} exclu : ${exclusion.reason} Repli : voix du navigateur.`);
  }
  const missing = entries.filter((entry) => force || !existsSync(join(outputDir, `${entry.slug}.mp3`)));
  const selected = missing.slice(0, limit);
  const items = selected.map((entry) => ({ ...entry, input: `${prefix}${entry.ttsInput ?? entry.text}` }));
  const characters = items.reduce((sum, item) => sum + item.input.length, 0);
  const estimatedUSD = characters / 1_000_000 * 13;
  const estimatedEUR = characters / 1_000_000 * 11.05;

  console.log(`Modèle: ${model} | Voix: ${voice} | Préfixe: ${prefix || 'aucun'}`);
  console.log(`${items.length} fichiers à générer | ${characters} caractères | estimation: ${estimatedUSD.toFixed(4)} USD / ${estimatedEUR.toFixed(4)} EUR`);
  if (dryRun) return;
  if (!process.env.MISTRAL_API_KEY) throw new Error('MISTRAL_API_KEY est absente.');

  mkdirSync(outputDir, { recursive: true });
  const generatedFiles = [];
  const failures = [];
  let cursor = 0;
  let completed = 0;
  let stopped = false;

  async function generate(item) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const response = await fetch('https://api.mistral.ai/v1/audio/speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.MISTRAL_API_KEY}` },
        body: JSON.stringify({
          model,
          input: item.input,
          voice_id: voice,
          language: 'en',
          response_format: 'mp3',
        }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!response.ok) {
        const message = (await response.text()).slice(0, 300);
        const error = new Error(`HTTP ${response.status} ${message}`);
        error.status = response.status;
        if ((response.status === 429 || response.status >= 500) && attempt < 3) {
          await sleep(2000 * attempt);
          continue;
        }
        throw error;
      }
      const contentType = response.headers.get('content-type') ?? '';
      let bytes;
      if (contentType.includes('application/json')) {
        const data = await response.json();
        if (typeof data.audio_data !== 'string') throw new Error('Réponse JSON sans audio_data.');
        bytes = Buffer.from(data.audio_data, 'base64');
      } else {
        bytes = Buffer.from(await response.arrayBuffer());
      }
      const validHeader = bytes.length >= 200 && (bytes.subarray(0, 3).toString('ascii') === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0));
      if (!validHeader) throw new Error(`Réponse audio invalide (${bytes.length} octets).`);
      const path = join(outputDir, `${item.slug}.mp3`);
      writeFileSync(path, bytes);
      return { path, bytes: bytes.length };
    }
    throw new Error('Échec après trois tentatives.');
  }

  async function worker() {
    while (!stopped) {
      const index = cursor++;
      if (index >= items.length) return;
      const item = items[index];
      try {
        const result = await generate(item);
        generatedFiles.push({ slug: item.slug, path: relative(root, result.path), bytes: result.bytes });
        completed++;
        console.log(`✅ ${item.slug} (${result.bytes} octets)`);
      } catch (error) {
        failures.push({ slug: item.slug, error: error.message });
        if (error.status === 401 || error.status === 403) stopped = true;
        console.error(`❌ ${item.slug}: ${error.message}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(3, items.length) }, () => worker()));
  const attempted = completed + failures.length;
  const report = {
    generatedAt: new Date().toISOString(),
    model,
    voice,
    emotion: emotion || null,
    pace: pace || null,
    requested: items.length,
    attempted,
    done: completed,
    failed: failures.length,
    alreadyPresent: entries.length - missing.length,
    deferred: missing.length - attempted,
    exclusions: TTS_EXCLUSIONS,
    characters,
    estimatedUSD: Number(estimatedUSD.toFixed(4)),
    estimatedEUR: Number(estimatedEUR.toFixed(4)),
    generatedFiles,
    failures,
  };
  const reportPath = join(outputDir, 'report-quality.json');
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`Terminé: ${completed} créés, ${failures.length} échecs, ${report.deferred} différés (${attempted}/${items.length} tentés), ${TTS_EXCLUSIONS.length} exclus. Rapport: ${reportPath}`);
  if (failures.length) process.exitCode = 1;
}

await main();
