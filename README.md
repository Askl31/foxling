# 🦊 Foxling

Application web ludique pour apprendre l’anglais à deux enfants de **4 et 6 ans**, guidée par **Foxy**, un petit renard bienveillant. Le parcours enfant est en anglais ; la création des profils et l’espace parent sont en français.

## Contenu actuel

- **152 mots** sur trois niveaux, **10 scènes de comptage**, **10 chansons** et **7 mini-jeux**.
- **84 histoires validées** : 24 histoires rédigées à la main et 60 histoires générées localement avec des phrases adaptées aux noms, verbes, adjectifs, couleurs, nombres et expressions.
- **167 visuels SVG** dans la galerie de revue : illustrations distinctes, cinq humeurs de Foxy et comptes de 1 à 10 vérifiés.
- **Progression indépendante par enfant** : révisions, historique, mots personnalisés et album sont isolés par profil. Les sauvegardes v1 sont migrées automatiquement vers le format v2.
- **Pédagogie SRS** : `New → D1 → D3 → D7 → D14 → D30 → Acquired`, 8 révisions maximum et 3 ou 5 nouveaux mots selon l’âge.
- **Accessibilité** : grandes cibles tactiles, focus visible, navigation clavier, textes masqués pour le profil de 4 ans, audio des questions et respect de `prefers-reduced-motion`.
- **Vie privée** : données dans `localStorage`, aucun traceur, export/import JSON et verrou parental par hash salé SHA-256.

## Développement

Prérequis : **Node.js 22.18 ou supérieur** (import TypeScript natif pour les scripts de contenu).

```bash
npm ci
npm run dev             # serveur de développement
npm test                # 96 tests unitaires et de régression
npm run build           # typage + build de production
npm run audit:content   # audit des mots, images, comptes et quiz
npm audit               # audit des dépendances
```

Générateurs reproductibles :

```bash
npm run build:art       # src/content/art.ts + public/art-review.html
npm run build:stories   # src/content/generated-stories.json
npm run audio:manifest -- --dry-run  # simulation du manifeste sans écriture
npm run audio:quality -- --dry-run   # volume et coût TTS sans appel API
```

## Audio et hors ligne

- **831 textes** sont référencés dans `public/audio/manifest.json` et **1 003 MP3** sont présents, avec les voix pré-générées Mistral Voxtral.
- La coquille PWA et les ressources déjà consultées sont mises en cache par le service worker. Une ressource non consultée n’est pas prétendument disponible hors ligne.
- Les mini-jeux utilisent le MP3 pré-généré résolu par le manifeste, sinon la voix du navigateur. Une page d’histoire dynamique peut aussi appeler `/api/tts` si une clé serveur est configurée, avant le repli voix.
- Sans clé, l’API répond **204**. Les audio dynamiques reçus sont mis en cache dans CacheStorage pour leurs prochaines lectures.
- La simulation complète détecte **240 nouveaux prompts ou chants sans MP3**. Ils ne sont pas ajoutés au manifeste commité avant leur synthèse ; les textes concernés utilisent le repli prévu.
- `Find the black one!`, `black, black, black!` et `Find the white one!` sont **exclus explicitement** après des guardrails Mistral : aucun nouvel appel n’est fait pour ces textes, même avec `--force`, et ils utilisent la voix du navigateur. Voir [la documentation audio](docs/GENERATION_VOIX.md#5-exclusions-explicites-de-prompts).

### Générer les voix après clonage

Le script `scripts/generate-quality-audio.mjs` utilise **Voxtral Mini TTS 3.1**, avec voix et diction configurables. Il simule le coût sans clé, ne lance aucun appel sans `--yes` et reprend les MP3 déjà présents.

```bash
npm run audio:manifest
npm run audio:quality -- --dry-run
npm run audio:quality -- --limit 3 --yes   # petit essai payant
npm run audio:quality -- --yes             # tout le lot payant
```

Consultez [**docs/GENERATION_VOIX.md**](docs/GENERATION_VOIX.md) pour configurer la clé, choisir Sky, Mary ou Harriet, lire le rapport et vérifier les fichiers avant de les committer.

## Architecture

```text
src/
├── engine/    moteur SRS pur, sessions, statistiques et validateur de lexique
├── content/   curriculum, histoires, chargeur et illustrations SVG
├── games/     mini-jeux et histoire interactive
├── speech/    audio pré-généré, cache, reconnaissance vocale et SFX
├── store/     profils, migration v1 → v2, sauvegarde et verrou local
├── parent/    tableau de bord parent en français
└── ui/        profils, accueil, session et rituel du dodo
```

La galerie `public/art-review.html` permet de contrôler visuellement les **152 mots + 10 scènes de comptage + 5 humeurs de Foxy**.
