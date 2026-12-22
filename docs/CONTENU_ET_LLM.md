# Contenu pré-généré et utilisation de Mistral

## Principe

Une session enfant n’appelle pas le modèle de chat Mistral. Les histoires, les mots, les images et les jeux sont embarqués dans l’application. La génération d’une histoire depuis l’espace parent et la synthèse des phrases non mise en cache sont des actions réseau explicites.

Contenu validé au 22 décembre 2026 :

- **152 mots**, 10 scènes de comptage, 10 chansons et 7 mini-jeux ;
- **167 visuels SVG** dans la galerie de revue ;
- **84 histoires** : 24 rédigées à la main, avec 100 pages au total, et 60 générées localement ;
- **831 entrées** dans le manifeste audio commité, avec **1 003 fichiers MP3** présents, dont d’anciens fichiers conservés pour compatibilité.

L’application et les ressources déjà consultées peuvent fonctionner hors ligne après leur mise en cache. Une ressource jamais téléchargée n’est pas garantie disponible hors ligne. La voix du navigateur dépend elle-même des voix installées sur l’appareil.

## Génération locale, sans clé ni coût

```bash
node scripts/build-story-bank.mjs --count 60
npm run build:art
npm run audit:content
```

- `build-story-bank.mjs` écrit `src/content/generated-stories.json` avec des templates adaptés au type de mot et un générateur pseudo-aléatoire déterministe.
- `build-art.mjs` écrit `src/content/art.ts` et `public/art-review.html`.
- `check-quizzes.mjs` vérifie notamment les mots, les illustrations, les comptes et les quiz.

Les fichiers générés doivent être modifiés par leurs scripts, puis relus dans le diff.

## Génération d’histoires en amont avec Mistral

La clé est lue uniquement dans `MISTRAL_API_KEY`. Ne la collez ni dans un fichier suivi par Git, ni dans un log ou une conversation.

```bash
node scripts/generate-content.mjs stories \
  --count 4 \
  --themes farm,food \
  --name Foxy \
  --out /tmp/foxling-stories.json
```

Cette commande de contrôle écrit dans `/tmp` et permet de relire le résultat avant une génération dans le dépôt. Sans `--out`, la destination est `src/content/generated-stories.json`. Les chemins relatifs sont résolus depuis la racine du dépôt ; les chemins absolus sont respectés.

Options disponibles :

- `--count` : nombre entier de 1 à 100 ;
- `--themes` : thèmes séparés par des virgules ;
- `--name` : prénom utilisé dans les templates ;
- `--passions` : centres d’intérêt séparés par des virgules ;
- `--out` : fichier JSON de destination.

Le mode hybride ne demande pas au LLM de rédiger les phrases. Il choisit 3 ou 4 acteurs parmi le curriculum ; les acteurs inconnus ou dupliqués sont écartés. Les pages, les questions et les illustrations sont assemblées localement avec `scripts/story-utils.mjs`, puis le lexique des pages est validé. Les histoires existantes sont conservées et les nouveaux identifiants uniques sont ajoutés : deux exécutions identiques ne se remplacent pas silencieusement.

Le modèle de chat utilisé est `mistral-small-latest`. Les tarifs et quotas peuvent changer : consultez la console Mistral et commencez avec un petit `--count`.

## Génération depuis l’espace parent

Le panneau **Générateur d’histoires IA** permet de choisir le profil concerné. Le bouton reste disponible sans clé de développement afin d’utiliser le proxy serveur :

- Netlify : `netlify/functions/generate-story.mjs`, route `/api/generate-story` ;
- Vercel : `api/generate-story.ts`, même route.

Définissez `MISTRAL_API_KEY` dans les variables d’environnement de la plateforme. La clé ne doit jamais être exposée dans le code navigateur.

En développement, une clé peut être fournie dans le panneau. Elle est conservée dans `sessionStorage` pour l’onglet et sert de secours si le proxy est indisponible. Utilisez « Oublier la clé » après le test.

La requête contient le prénom, les passions et les mots réellement au stade `D14`, `D30` ou `Acquired`. Les mots-outils grammaticaux ne sont pas comptés comme appris. Si aucun mot n’est encore appris, un petit lexique de secours est utilisé. La réponse est validée localement avant l’aperçu ; une histoire rejetée n’est pas affichée comme valide. Cet aperçu est temporaire : pour ajouter durablement des histoires à la banque, utilisez le générateur en amont.

## Audio pré-généré

### 1. Contrôler le manifeste sans l’écrire

```bash
node scripts/build-tts-manifest.mjs --dry-run
```

Au 22 décembre 2026, la simulation contient **1 071 textes** : les 831 entrées existantes, toutes avec leur MP3, et **240 nouveaux textes** à synthétiser. Le générateur conserve les anciennes entrées et leurs slugs, puis ajoute les consignes adaptées aux types de mots et les chants de secours qui n’ont pas de chanson correspondante. `Find the black one!`, `black, black, black!` et `Find the white one!` sont retirés après des HTTP 403 `guardrail_violation` ; ces prompts utilisent la voix du navigateur.

Le manifeste commité reste volontairement à 831 entrées tant que ces nouveaux MP3 ne sont pas générés. Les nouveaux prompts utilisent ainsi directement le repli prévu au lieu de référencer un fichier absent. Les exclusions sont listées dans la propriété `exclusions` du manifeste régénéré et dans `scripts/tts-exclusions.mjs`.

### 2. Régénérer le manifeste et les MP3

```bash
npm run audio:manifest
npm run audio:quality -- --limit 3 --yes
npm run audio:quality -- --yes
npm run audio:manifest -- --dry-run
```

La première commande réécrit `public/audio/manifest.json`. Le script `quality` utilise **Voxtral Mini TTS 3.1**, Sky (`voice_1786`) et les tags `playful + slow` par défaut. `--limit 3` limite le premier essai payant ; la commande suivante termine le lot en ignorant les fichiers déjà présents. La simulation finale doit annoncer zéro MP3 à générer. Les slugs exclus `find-the-black-one-ghe`, `black-black-black-6a` et `find-the-white-one-r48` ne sont jamais demandés, même avec `--force`, et leurs prompts restent lus par la voix du navigateur.

Le rapport `public/audio/report-quality.json` indique les réussites, les échecs, les réglages et le coût estimatif. Consultez [**docs/GENERATION_VOIX.md**](GENERATION_VOIX.md) pour configurer la clé, comparer les voix et personnaliser la diction. L’ancien `scripts/generate-audio.mjs` reste disponible pour Voxtral 3.0.

### 3. Phrases dynamiques et ordre de lecture

Pour une page d’histoire non pré-générée, `src/games/StoryView.tsx` utilise `fetchAndCacheAudio` :

1. cache CacheStorage ou MP3 pré-généré ;
2. `POST /api/tts` si une clé serveur est configurée ;
3. voix du navigateur si aucun audio exploitable n’est disponible.

Les mini-jeux utilisent `playAudio` : MP3 pré-généré si son entrée est résolue, sinon voix du navigateur. Ils n’appellent pas le proxy TTS dynamique.

Sans clé serveur, `/api/tts` répond **204**. Les réponses **401/403** suspendent les nouveaux appels dynamiques pendant 5 minutes ; les erreurs serveur pendant 30 secondes. Les audio dynamiques reçus sont mis dans CacheStorage pour leurs prochaines lectures.

Routes serveur :

- Netlify : `netlify/functions/tts.mjs` ;
- Vercel : `api/tts.ts` et `server/ttsCore.ts` ;
- développement et preview Vite : `vite.config.ts`.

## Vérification avant publication

```bash
npm test
npm run build
npm run audit:content
npm audit --audit-level=critical
node scripts/build-tts-manifest.mjs --dry-run
git diff --check
git status --short
```

Relisez le diff et ajoutez uniquement les chemins concernés avec `git add -- <chemins>`. N’utilisez pas `git add -A` et ne commitez pas `node_modules`, `dist`, les fichiers temporaires ou les `*.tsbuildinfo` modifiés par le build.
