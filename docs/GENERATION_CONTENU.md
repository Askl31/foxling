# Procédure de génération du contenu

Cette procédure couvre les illustrations, les banques d’histoires et les voix. Les générations Mistral sont des opérations **en amont**, jamais nécessaires au déroulement normal d’une session enfant.

> Sécurité : ne communiquez jamais votre clé Mistral. Chargez-la dans l’environnement de votre shell ou dans les variables secrètes de la plateforme. Ne la placez pas dans `.env` suivi par Git, dans le code, dans un log ou dans une conversation.

## 0. Prérequis et état initial

- Node.js **22.18 ou supérieur**, requis pour les imports TypeScript natifs des scripts de contenu ;
- un accès en écriture au dépôt ;
- pour les étapes payantes optionnelles, une clé Mistral et connaissance des tarifs et quotas applicables.

```bash
cd /workspace/github__Askl31__foxling
npm ci
npm test
npm run build
npm run audit:content
git status --short
```

Conservez les changements existants et ne réinitialisez pas le répertoire de travail. Les commandes de génération modifient des fichiers suivis : relisez leur diff avant de les ajouter à Git.

## 1. Illustrations et banque locale — sans clé

```bash
npm run build:art
node scripts/build-story-bank.mjs --count 60
npm run audit:content
```

Fichiers produits :

- `src/content/art.ts` ;
- `public/art-review.html` ;
- `src/content/generated-stories.json`.

Ouvrez `public/art-review.html` pour contrôler les **152 mots + 10 scènes de comptage + 5 humeurs de Foxy**. La banque locale contient 60 histoires ; avec les 24 histoires rédigées à la main, l’application en propose 84.

Après relecture, ajoutez seulement ces chemins :

```bash
git add -- src/content/art.ts public/art-review.html src/content/generated-stories.json
git diff --cached --check
git status --short
```

## 2. Histoires avec Mistral — optionnel et payant

Chargez `MISTRAL_API_KEY` dans l’environnement sans l’afficher. Commencez par une sortie isolée :

```bash
node scripts/generate-content.mjs stories \
  --count 1 \
  --themes farm \
  --name Foxy \
  --out /tmp/foxling-stories.json
```

Vérifiez le JSON, les phrases, les questions et les identifiants d’images. Pour ajouter les histoires à la banque du dépôt, relancez avec le nombre et les thèmes souhaités **sans `--out`** :

```bash
node scripts/generate-content.mjs stories --count 4 --themes farm,food --name Foxy
npm run audit:content
npm test
```

La destination par défaut est `src/content/generated-stories.json`. Les histoires existantes sont fusionnées avec les nouvelles ; les identifiants uniques évitent qu’une seconde exécution remplace silencieusement la première. `--count` accepte un entier de 1 à 100.

En cas de doute, utilisez de nouveau `--out /tmp/...` et ne touchez pas au fichier du dépôt. Après relecture :

```bash
git add -- src/content/generated-stories.json
git diff --cached --check
```

## 3. Voix pré-générées — optionnel et payant

### Contrôle sans écriture

```bash
node scripts/build-tts-manifest.mjs --dry-run
```

Au 22 décembre 2026, le manifeste commité contient **831 entrées et 15 270 caractères**, et le dossier contient **1 003 MP3**. La simulation complète propose 1 071 entrées : 831 sont déjà disponibles et 240 restent à synthétiser. `Find the black one!`, `black, black, black!` et `Find the white one!` sont exclus explicitement après des HTTP 403 `guardrail_violation` et utilisent la voix du navigateur. Ces valeurs évolueront avec le curriculum et les MP3 réellement présents.

### Génération complète

```bash
npm run audio:manifest
npm run audio:quality -- --dry-run
npm run audio:quality -- --limit 3 --yes
npm run audio:quality -- --yes
npm run audio:manifest -- --dry-run
```

- La première commande réécrit `public/audio/manifest.json` en conservant les anciennes entrées et en ajoutant les prompts actuels, sauf ceux de `scripts/tts-exclusions.mjs`.
- `find-the-black-one-ghe`, `black-black-black-6a` et `find-the-white-one-r48` ne sont ni émis dans le manifeste ni envoyés à l’API, même avec `--force`. Ce ne sont pas des reformulations destinées à contourner les guardrails : les textes sont conservés et utilisent la voix du navigateur.
- La simulation `audio:quality -- --dry-run` ne demande aucune clé et estime le volume et le coût.
- `--limit 3 --yes` permet un premier essai payant ; la commande suivante reprend les fichiers manquants et ignore ceux déjà présents.
- Le script utilise **Voxtral Mini TTS 3.1**, Sky (`voice_1786`) et `playful + slow` par défaut. La simulation finale doit indiquer **0 à générer**. Sinon, lisez `public/audio/report-quality.json` et corrigez la cause avant de relancer.
- Consultez [**docs/GENERATION_VOIX.md**](GENERATION_VOIX.md) pour les autres voix, la configuration de la clé et les réglages de diction.

Ne régénérez pas seulement le manifeste pour une mise en production : des entrées sans MP3 provoqueraient une requête de fichier absent avant le repli. Tant que les nouveaux MP3 ne sont pas prêts, conservez le manifeste commité existant.

Après relecture des fichiers et du rapport, stagez explicitement le manifeste et chaque MP3 retenu. Ne stagez pas tout le répertoire sans contrôle.

## 4. Génération à la demande dans l’espace parent

Cette étape est indépendante des banques pré-générées et nécessite le réseau.

1. Dans Netlify ou Vercel, définissez la variable secrète `MISTRAL_API_KEY`.
2. Déployez les routes `/api/generate-story` et `/api/tts` fournies par le dépôt.
3. Dans **Espace parent → Réglages & Sécurité → Générateur d’histoires IA**, choisissez le profil puis lancez l’aperçu.

Le proxy serveur est utilisé sans clé dans le navigateur. En développement uniquement, une clé saisie dans le panneau reste dans `sessionStorage` et sert de secours si le proxy échoue. Le bouton « Oublier la clé » la supprime.

Seuls les mots aux stades `D14`, `D30` et `Acquired` sont proposés comme vocabulaire appris. Les mots-outils ne faussent plus cette sélection. La réponse est validée localement avant affichage. L’aperçu parent n’est pas ajouté automatiquement à la banque persistante.

## 5. Audio, hors ligne et limites

- Les mini-jeux lisent un MP3 pré-généré résolu par le manifeste, sinon la voix du navigateur.
- Une page d’histoire dynamique peut utiliser CacheStorage, le MP3 pré-généré, `/api/tts`, puis la voix du navigateur.
- Sans clé TTS, l’API répond 204 et le repli voix est utilisé.
- Après 401/403, les appels TTS dynamiques sont suspendus 5 minutes ; après une erreur serveur, 30 secondes.
- Seules la coquille et les ressources déjà mises en cache sont disponibles hors ligne. Les voix du navigateur dépendent de l’appareil.

## 6. Vérification finale et publication

```bash
npm test
npm run build
npm run audit:content
npm audit --audit-level=critical
node --check scripts/story-utils.mjs
node --check scripts/build-story-bank.mjs
node --check scripts/generate-content.mjs
node --check scripts/build-tts-manifest.mjs
node --check scripts/tts-exclusions.mjs
node --check scripts/generate-quality-audio.mjs
node scripts/build-tts-manifest.mjs --dry-run
git diff --check
git status --short
```

Après le build, ne commitez pas les `*.tsbuildinfo` modifiés. Relisez le diff complet, vérifiez l’absence de secrets et stagez uniquement les chemins du changement :

```bash
git add -- <chemins-explicites>
git diff --cached --check
git diff --cached --stat
git status --short
```

N’utilisez pas `git add -A`. Une poussée sur `main` déclenche le déploiement configuré : demandez une confirmation explicite avant de commiter ou pousser cette branche protégée.
