# Tri des branches absentes d'integration (30/12/2026)

Référence : `integration/recette-2026-10-29` à `b3471879f`. Méthode : chaque ligne de `src/main` ajoutée par la branche est
cherchée dans integration ; le code restant est lu ; conflits simulés avec la branche du rattrapage d'UG. Lecture seule :
aucun test joué, rien fusionné, rien supprimé.

## Déjà livrées (rien à reprendre)

| Branche | Livrée par |
|---|---|
| claude/project-thread-ckuhxw (vente dépôt, liste des produits) | `948e160c6` |
| claude/project-thread-k5ggtw (doublon client / tiers payant) | `4c3a1100d`, écrit autrement |
| PRES-/plan1512-point8-9-suggestion-explication | `5fc70c7d7` (migration devenue V8.7.2) |
| PRES-/plan0412-lot-g-ticket-monnaie-306a33 | `eea223f9b` |
| PRES-/controle-bons-a-la-demande | `1ebf3025c` |
| PRES-/annulation-bl-lots | `46d1a0276` |

## En attente de l'utilisateur

| Branche | État | Effort | Conflits |
|---|---|---|---|
| PRES-/menus-hors-ca-1812-15af7b (menus « tout compris ») | essai demandé le 25/12 ; ces menus ne sont pas dans la version finale 7 installée depuis sur domain2 | moyen | 6 fichiers |
| PRES-/chiffre-complet-2012-5dab11 (chiffres sans l'effet du prélèvement) | essai sur domain4 ; touche l'argent | faible | aucun |
| PRES-/cas4-2212 (mots de passe MariaDB) | essai sur domain3 ; la branche à garder pour le cas 4 | faible après validation | aucun |

## À reprendre

| Branche | Pourquoi | Effort | Conflits |
|---|---|---|---|
| correctif/ticketz-decoupage-2611 | défaut toujours dans le code : ancien ticket Z de plus de 40 lignes, le corps est imprimé presque en entier puis à nouveau par morceaux | faible | aucun |
| claude/new-session-x0r5ya, une seule partie | « Liste des bons avec produits » (PDF) : absente d'integration. Le reste est livré, refait ou dépassé | moyen, à réécrire | non mesuré ; ne jamais fusionner la branche |

## Facultatives

| Branche | Avis |
|---|---|
| plan/ecrans-responsive | Barres de filtres coupées sur petit écran. Premier commit testé le 13/11 (49/49), second enregistré sans test. Mesurer d'abord si le défaut existe encore ; 3 fichiers en conflit |
| PRES-/dates-fiche-article | La date de création est livrée. Restent les déclencheurs en base : gain de vitesse seulement, mais ils agissent sur chaque vente. À ne reprendre que si la fiche est mesurée lente |

## À abandonner

| Branche | Pourquoi |
|---|---|
| PRES-/presentations-saisies-335d16 | abandonnée par l'utilisateur le 09/11 |
| essai/cas4-2311 | code de sécurité identique à cas4-2212 |
| essai/cas4-9080, PRES-/cas4-lot-4c-archives-e5f376, PRES-/vigilant-pare-ce7bc4, PRES-/determined-khayyam-d98c43 | étapes antérieures du cas 4 |
| PRES-/beautiful-kare-259612 | autre version des archives chiffrées (clé séparée) ; à garder jusqu'à la validation du cas 4, puis abandonner |

« Abandonner » veut dire ne pas fusionner. Aucune branche n'est supprimée sans l'accord de l'utilisateur.

La fusion de produits (`fusionArticle`) est traitée à part : mise à jour confiée à sa session d'origine le 30/12.
