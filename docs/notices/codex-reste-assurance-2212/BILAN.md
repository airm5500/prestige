# Bilan : message des assurances, tâches et passage au comptant (22/12/2026)

Branche `PRES-/message-reste-assurance-2212` (`38e0d30e4`), qui contient `PRES-/lot-ecrans-2212`. Codex : favorable à la
sixième relecture. Non fusionnée : accord de l'utilisateur et campagne complète à faire.

## Contenu

- Vente assurance : taux saisi au-dessus du reste gardé, caissière prévenue, calcul inchangé ; la question à 100 %
  annonce les montants. Aucun changement du moteur de calcul.
- « DONT COMPTANT » et « DONT PART CLIENT » à jour après une saisie de taux ou de prix de référence.
- Tâches : deux boutons nommés (prix de la vente, prix de la fiche), prix de la fiche vérifié au clic, clavier.
- Passage d'assurance à comptant : la question ne déplace plus les boutons.
- Confirmation d'icône (environ 150 écrans) : une lecture de douchette ne confirme plus.

## Relevés de Codex, reconfirmés puis prouvés par un test rouge

| Relevé | Décision |
|---|---|
| Texte « 100 % de cette ligne » avec un prix de référence plus bas | corrigé |
| Saisie ou confirmation tardive qui cache la question suivante | corrigé |
| Double-clic puis douchette : ligne supprimée | corrigé |
| Focus repris malgré un clic ailleurs | corrigé |
| Entrée gardée enfoncée, question cachée, montants en retard | corrigé |
| Question sortie de l'écran à la molette | corrigé |
| Écart d'arrondi de moins de 1 F ; vente close pour la route en lecture seule | écartés |
| Message au-dessus de la zone visible | non reproduit, écarté |

## Vérifications

- Où la donnée apparaît : message, question, montants à droite, net du serveur, base, ticket. Rapprochement :
  `prix-reference/test-reste-assurance-2212.js` (40/40).
- Règles de calcul : `PartsDeLaLigneCoherenceTest` (60 000 lignes tirées, graine fixe).
- Traces : stock -2 et -1, un seul mouvement de caisse, lecture seule tant que la question est posée.
- Non-régression : prise en charge totale 31, deux assurances 12, base par assurance 21, ticket 23, net 8, bilan 25,
  saisie 27, refus 20, ligne comptant 23 + 21 + 11, comptant 34, tâches 27, survol 16, confirmations 22, manque en
  rayon 36. Tous au vert.
- Les dernières corrections de la vente (après `f50d65b2e`) ont été rejouées sur le message des assurances et la prise
  en charge totale ; les autres tests seront rejoués après fusion, avec la campagne.

## Limites

- Un arrêt isolé de `test-prise-en-charge-totale` (16 h 23) : article tapé non ajouté, non reproduit ensuite (4 passages
  au vert). Cause inconnue, à rapprocher de « article introuvable » intermittent.
