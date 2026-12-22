# 🦊 Foxling — Suivi du projet

Dernière mise à jour : **22 décembre 2026** · Branche : `main`.

## Bilan fonctionnel

| Domaine | État | Preuve dans le projet |
|---|---|---|
| Anglais ludique pour les 4–6 ans | ✅ | Parcours enfant en anglais, Foxy, jeux courts et rituel du dodo |
| Deux profils indépendants | ✅ | `wordStates`, historique, album et mots personnalisés indexés par `profileId` |
| Migration des sauvegardes | ✅ | Format v2, attribution des anciennes données au profil actif, import JSON validé |
| Curriculum | ✅ | 152 mots, 10 scènes de comptage, 10 chansons et 7 mini-jeux |
| Histoires | ✅ | 84 histoires : 24 rédigées à la main + 60 générées localement |
| Concordance images / mots | ✅ | 167 visuels dans `public/art-review.html`, identifiants SVG uniques et aucun fallback ferme silencieux |
| Choix des histoires | ✅ | Lexique limité aux mots appris ou prévus dans la session, avec générateur de secours |
| Déroulement d’une session | ✅ | Nouveau mot présenté avant le jeu, statistiques calculées avec le résultat courant |
| Audio | ✅ | 831 textes au manifeste, 1 003 MP3, cache PWA, repli voix et arrêt des appels après 401/403 |
| Accessibilité | ✅ | Cibles larges, clavier, focus visible, questions audio et `prefers-reduced-motion` |
| Confidentialité | ✅ | Stockage local, aucun traceur, export/import et verrou parental salé |

## Corrections majeures de cet audit

- Séparation des progrès qui étaient auparavant partagés entre les deux enfants.
- Correction du changement d’ordre des hooks React lors du déverrouillage parental.
- Introduction des nouveaux mots déplacée **avant** leur première activité.
- Correction des images des histoires générées qui retombait sur la scène de ferme.
- Remplacement des phrases non naturelles (« a happy », « an eat », « a thankyou ») par des templates grammaticaux selon le type de mot.
- Ajout de véritables scènes de 1 à 10 objets pour les histoires de nombres.
- Refonte de Foxy et des pictogrammes ambigus : couleurs, météo, famille, pièces, politesse et animaux.
- Suppression de la réussite automatique de `Say it!` lorsque la reconnaissance vocale est absente.
- Réservation de `Simon Says` aux verbes et de `Feed Foxy` aux aliments ; chansons filtrées selon le mot révisé.
- Correction du service worker pour ne plus transformer les API ou ressources absentes en page HTML.
- Générateurs réparés : options CLI et chemins absolus respectés, 152 mots extraits, acteurs valides et identifiants d’histoires uniques lors des fusions.
- Ajout de `generate-quality-audio.mjs` pour Voxtral 3.1 : simulation de coût, voix et diction configurables, reprise des MP3 et arrêt sur 401/403, couvert par cinq tests sans appel réel.
- Exclusion explicite de trois textes après des guardrails Mistral : aucun appel, même avec `--force`, retrait du manifeste régénéré et repli testé vers la voix du navigateur.
- Correction du rapport audio après arrêt sur 403 : `attempted` distingue les appels réels du lot sélectionné et `deferred` compte aussi les fichiers jamais tentés.
- Générateur IA parent utilisable via le proxy sans clé locale, avec choix du profil et distinction entre mots appris et mots-outils.
- Normalisation des prénoms avec tiret, ponctuation des questions et suppression de l’article devant `rain` ; annulation d’une suppression sans changement d’onglet.
- Mise à jour de Vite, Vitest, TypeScript et du plugin React : **0 vulnérabilité npm**.

## Vérifications effectuées

```text
npm test                96/96 tests dans 16 fichiers
npm run build           typage TypeScript + build Vite 8.4.5 réussis
npm run audit:content   152 mots, 100 pages rédigées à la main, 60 histoires générées, 10 comptes validés
npm audit               0 vulnérabilité
```

Revue visuelle rasterisée des illustrations et parcours Chromium en **1024 × 768** :

- création de deux profils ;
- introduction de `cat`, `dog`, `duck` avant les jeux ;
- session et histoire jusqu’au rituel du dodo ;
- vérification des trois mots chez Léa et de zéro mot chez Noé ;
- statistiques parent par profil ;
- activation du PIN, rechargement et déverrouillage ;
- génération parent simulée pour Noé sans clé locale, avec le bon profil et le lexique de secours ;
- annulation puis confirmation d’une suppression de profil ;
- **aucune erreur JavaScript ni erreur console** lors du parcours final sans clé TTS.

## Limites et points à valider sur appareil réel

- Le parcours automatisé utilise Chromium en format tablette ; les gestes tactiles, haut-parleurs et voix d’une tablette physique restent à valider.
- Les nouveaux textes non pré-générés utilisent la voix du navigateur dans les jeux ; les pages d’histoire peuvent aussi appeler l’API TTS si elle est configurée. Seules les ressources déjà mises en cache sont garanties hors ligne.
- Le générateur audio détecte 240 nouveaux prompts ou chants sans MP3 dans le sandbox. Leur synthèse payante n’y a pas été lancée et le manifeste commité reste à 831 entrées. Trois textes bloqués par les guardrails Mistral sont exclus explicitement et utilisent la voix du navigateur ; les MP3 générés sur le poste local ne changent ces comptes qu’après leur publication.
- Les anciens progrès v1 étaient communs : ils sont attribués au profil actif lors de la migration, car il est impossible de les répartir rétrospectivement entre les enfants.
