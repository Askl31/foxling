# Génération des voix Voxtral de qualité

Ce guide utilise les scripts présents dans le dépôt après un `git clone` :

- `scripts/build-tts-manifest.mjs` : conserve les entrées audio existantes et ajoute les prompts actuels, hors exclusions explicites ;
- `scripts/tts-exclusions.mjs` : centralise les slugs exclus, leur raison et leur repli ;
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

- **240 MP3 manquants** ;
- **11 614 caractères**, tags compris ;
- environ **0,1510 USD / 0,1283 EUR**, hors éventuels minimums de facturation.

Sans tags, le volume est de 4 894 caractères, environ 0,0636 USD / 0,0541 EUR. Vérifiez les tarifs et quotas de votre compte avant `--yes`.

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

Le script ignore les MP3 déjà présents. Après une erreur, corrigez la cause puis relancez d’abord `npm run audio:quality -- --dry-run` : le nombre de manquants doit avoir diminué. S’il reste identique ou si des MP3 déjà créés sont annoncés, n’utilisez pas `--yes` et vérifiez le dossier `public/audio`, la racine du projet et d’éventuels nettoyage ou changement de clone. Cela évite de payer deux fois la même synthèse.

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

## 5. Exclusions explicites de prompts

`scripts/tts-exclusions.mjs` contient actuellement trois exclusions, toutes causées par un HTTP 403 `guardrail_violation`, code 1920 :

| Slug | Texte | Repli |
|---|---|---|
| `find-the-black-one-ghe` | `Find the black one!` | `browser-speech` |
| `black-black-black-6a` | `black, black, black!` | `browser-speech` |
| `find-the-white-one-r48` | `Find the white one!` | `browser-speech` |

Ces exclusions ne contournent pas les décisions de Mistral et ne déguisent pas les textes. Le générateur retire les slugs avant la sélection des fichiers, **même avec `--force`**, et les consigne dans `exclusions` du rapport. Le générateur de manifeste retire également ces entrées, y compris si elles proviennent d’un ancien manifeste, et recopie la liste dans la propriété `exclusions` du JSON.

Comme ces prompts ne sont plus résolus par le manifeste, `playAudio` appelle directement la voix du navigateur sans tenter de charger un MP3 absent. Les autres fichiers manquants peuvent être générés normalement. Ne retirez une exclusion qu’après une revue explicite du blocage correspondant par Mistral, puis régénérez le manifeste et l’audio concerné.

## 6. Comprendre le rapport

`public/audio/report-quality.json` contient :

- le modèle, la voix, l’émotion et le rythme ;
- `requested` : le nombre de fichiers sélectionnés pour le lot et son devis ;
- `attempted` : le nombre d’appels réellement tentés, `done` et `failed` leurs résultats ;
- `deferred` : les fichiers non tentés, y compris après un arrêt sur 401/403 ou à cause de `--limit` ;
- les caractères et le coût estimés pour le lot sélectionné, qui peuvent surpasser la facturation réelle si le lot est interrompu ;
- `generatedFiles` : les chemins relatifs des MP3 créés, utiles pour la relecture et l’ajout Git ;
- `failures` : les erreurs par slug, sans la clé API ;
- `exclusions` : les slugs volontairement exclus, leur raison et leur repli.

Une erreur **401/403** arrête les nouveaux appels au lieu de multiplier les tentatives. Pour une 401, vérifiez la clé et les permissions Voxtral TTS. Une 403 peut aussi être un `guardrail_violation` : dans ce cas, ne reformulez pas le texte pour contourner le blocage ; utilisez une exclusion documentée ou demandez une revue à Mistral. Ne partagez jamais la clé pour demander de l’aide.

## 7. Vérifier avant de committer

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
git add -- scripts/tts-exclusions.mjs \
  scripts/build-tts-manifest.mjs \
  scripts/build-tts-manifest.test.mjs \
  scripts/generate-quality-audio.mjs \
  scripts/generate-quality-audio.test.mjs \
  public/audio/manifest.json \
  public/audio/report-quality.json \
  public/audio/*.mp3

git diff --cached --check
git diff --cached --stat
git status --short
```

N’utilisez pas `git add -A`. Si `main` est protégée, suivez les règles du dépôt ou ouvrez une pull request plutôt que de forcer le push.
