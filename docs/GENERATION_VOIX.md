# Génération des voix Voxtral de qualité

Ce guide utilise les scripts présents dans le dépôt après un `git clone` :

- `scripts/build-tts-manifest.mjs` : conserve les entrées audio existantes et ajoute les prompts actuels ;
- `scripts/generate-quality-audio.mjs` : génère les MP3 manquants avec **Voxtral Mini TTS 3.1**, écrit le rapport `public/audio/report-quality.json` et reprend les fichiers déjà présents ;
- `scripts/generate-quality-audio.test.mjs` : teste le générateur avec une API simulée, sans appel réel.

L’ancien `scripts/generate-audio.mjs` reste disponible pour compatibilité avec Voxtral 3.0. Pour une nouvelle génération, utilisez le script `quality`.

## 1. Prérequis

- **Node.js 22.18 ou supérieur** ;
- une clé Mistral autorisée pour **Voxtral TTS** et un workspace avec crédits API ou pay-as-you-go ;
- les dépendances du projet :

```bash
npm ci
```

Ne collez jamais la clé dans le chat, le code, un rapport ou une commande commitée.

### Bash / macOS / Linux

```bash
read -rsp "Clé Mistral : " MISTRAL_API_KEY; echo
export MISTRAL_API_KEY
```

### Windows PowerShell

```powershell
$secure = Read-Host "Clé Mistral" -AsSecureString
$env:MISTRAL_API_KEY = [System.Net.NetworkCredential]::new('', $secure).Password
```

## 2. Préparer le manifeste et simuler le coût

```bash
npm run audio:manifest
npm run audio:quality -- --dry-run
```

La première commande réécrit `public/audio/manifest.json`. La seconde ne demande aucune clé et n’appelle pas l’API.

Avec le curriculum actuel et les réglages par défaut `playful + slow`, le résultat attendu est :

- **243 MP3 manquants** ;
- **11 756 caractères**, tags compris ;
- environ **0,1528 USD / 0,1299 EUR**, hors éventuels minimums de facturation.

Sans tags, le volume est de 4 952 caractères, environ 0,0644 USD / 0,0547 EUR. Vérifiez les tarifs et quotas de votre compte avant `--yes`.

## 3. Choisir la voix

| Voix | Langue | `MISTRAL_TTS_VOICE` |
|---|---|---|
| Sky | Anglais britannique | `voice_1786` |
| Mary | Anglais britannique | `voice_1787` |
| Harriet | Anglais britannique | `voice_590` |
| Sheila | Anglais américain | `voice_478` |

Sky est la valeur par défaut. Exemples Bash :

```bash
export MISTRAL_TTS_VOICE=voice_1787
```

PowerShell :

```powershell
$env:MISTRAL_TTS_VOICE = "voice_1787"
```

La liste complète et les échantillons sont dans la [bibliothèque de voix Mistral](https://docs.mistral.ai/studio/audio/text-to-speech/voices).

## 4. Faire un essai puis générer le lot

Essai limité à trois fichiers, avec confirmation explicite des appels payants :

```bash
npm run audio:quality -- --limit 3 --yes
```

Écoutez les fichiers listés dans `generatedFiles` du rapport. Si vous changez de voix après cet essai, supprimez uniquement ces MP3 de test avant de relancer afin de ne pas mélanger les voix.

Génération de tous les fichiers manquants avec la voix choisie :

```bash
npm run audio:quality -- --yes
```

Le script ignore les MP3 déjà présents. Après une erreur, corrigez la cause puis relancez la même commande : seuls les fichiers manquants sont repris.

### Personnaliser la diction

Variables acceptées :

- `MISTRAL_TTS_MODEL` : `voxtral-mini-tts-3-1` par défaut ;
- `MISTRAL_TTS_EMOTION` : `playful` par défaut ;
- `MISTRAL_TTS_PACE` : `slow` par défaut.

Pour une diction naturelle sans tags, en Bash :

```bash
MISTRAL_TTS_EMOTION= MISTRAL_TTS_PACE= npm run audio:quality -- --yes
```

Les émotions et rythmes acceptés sont validés par le script. Le modèle ajoute aussi `language: "en"` pour garantir la prononciation anglaise.

## 5. Comprendre le rapport

`public/audio/report-quality.json` contient :

- le modèle, la voix, l’émotion et le rythme ;
- le nombre de fichiers demandés, créés, différés et en échec ;
- les caractères facturés estimés et le coût indicatif ;
- `generatedFiles` : les chemins relatifs des MP3 créés, utiles pour la relecture et l’ajout Git ;
- `failures` : les erreurs par slug, sans la clé API.

Une erreur **401/403** arrête les nouveaux appels au lieu de multiplier les tentatives. Vérifiez alors les permissions Voxtral TTS, les crédits API et la validité de la clé. Ne la partagez pas pour demander de l’aide.

## 6. Vérifier avant de committer

```bash
npm run audio:manifest -- --dry-run
npx vitest run scripts/generate-quality-audio.test.mjs
npm test
npm run build
npm run audit:content
git status --short
```

La simulation du manifeste doit annoncer **0 MP3 à générer**. Écoutez aussi plusieurs fichiers : les tests vérifient les fichiers et le comportement du script, pas la qualité sonore.

Ne commitez pas un manifeste qui référence des MP3 encore absents. Pour annuler uniquement sa régénération :

```bash
git restore -- public/audio/manifest.json
```

Après relecture, stagez les chemins explicitement :

```bash
git add -- scripts/generate-quality-audio.mjs \
  scripts/generate-quality-audio.test.mjs \
  public/audio/manifest.json \
  public/audio/report-quality.json \
  public/audio/*.mp3

git diff --cached --check
git diff --cached --stat
git status --short
```

N’utilisez pas `git add -A`. Si `main` est protégée, suivez les règles du dépôt ou ouvrez une pull request plutôt que de forcer le push.
