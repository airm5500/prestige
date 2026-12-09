# Contre-vérification Codex : plan du 08/12, point 8 (tableau de bord pharmacien)

Tu contre-vérifies **en lecture seule** : aucun test lancé, aucune écriture en base ni dans le dépôt, aucun commit,
n'ouvre pas `D:\CONF`. Réponds en français ; ta réponse finale est le contenu de `RETOUR_CODEX.md` (ce dossier).

Branche `PRES-/plan0812-point8-tableau-bord` : `git diff d791dc7ab...HEAD`.

## Besoin validé par l'utilisateur
- Carte « Top 10 des marges du mois » : boutons 2 mois, 3 mois (les derniers mois fermés) qui refont l'analyse sur
  la période choisie, sélecteur à la façon de la carte « Fréquentation horaire » ; ajouter stock restant (stock total),
  VMJ et couverture (couv).
- Nouvelle carte « CA par semaine », à côté de « Activité des équipes » (qui prenait toute la largeur avec un espace
  vide) : CA de la semaine, comparaison à la semaine d'avant, ou choix d'une semaine.

## Ce qui a changé
- `AnalyseMargesService` : `periodeTopMarges`, `ajouterStock` (rayon + réserve de l'emplacement, prévision du mois),
  `indicateursStock` (règles de `OrderServiceImpl.vmjAffichee` / `couvertureReappro`).
- `TableauBordRessource` : `top-marges?periode=mois|2mois|3mois` ; `GET ca-semaine?date=&aujourdhui=`.
- `TableauBordServiceImpl.caSemaine`, `comparerSemaines`, `joursEcoules` (mêmes ventes que la tuile « CA net du jour »).
- `TableauBord.js` : sélecteur de période, colonnes Stock / VMJ / Couv, carte `casemaine` (l6) après `activite`
  (l12 → l6), `ordonner` (une carte jamais vue se place après sa voisine de la liste par défaut).
- Tests : `TableauBordPoint8CoherenceTest`, `src/test/e2e/plan0812/test-ordre-cartes-coherence-0812.js`,
  `src/test/e2e/plan0812/test-tableau-bord-point8-0812.js`.

## Questions (pour chaque point : fichier et ligne, introduit ou préexistant, gravité, test qui le prouverait)
1. Les chiffres sont-ils justes et cohérents avec les autres écrans (Marges › Analyse, fenêtre de commande pour
   VMJ / couverture, tuile CA du jour, courbe d'évolution) ? Emplacement, produits détail, prévision absente.
2. Périodes : bornes (inclusives / exclusives), changement d'année, fuseau, cache (clé, durée, « Actualiser »).
3. CA par semaine : jour « aujourd'hui » transmis par le client (borné), semaine future, semaine sans vente,
   comparaison à jours égaux, arrondis.
4. Ordre et largeur des cartes : effet sur les dispositions déjà mémorisées, droits (activité absente), impression PDF
   du tableau de bord, personnalisation (glisser, retirer, remettre).
5. Performances : requête du stock pour 500 produits (« Voir plus »), requête de la semaine, appels supplémentaires.
6. Échappement HTML, ergonomie (colonnes serrées sur une carte l6), textes.
7. Les tests prouvent-ils ce qu'ils annoncent (oracles indépendants, cas variés, remise des préférences) ?
8. Toute autre erreur : règles de `CLAUDE.md`.

Retour : liste numérotée ; chaque point classé confirmé, suspecté ou remarque.
