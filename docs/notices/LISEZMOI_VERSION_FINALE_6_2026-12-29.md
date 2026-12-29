# Prestige : version finale 6 du 29/12/2026

- Fichier : `prestige-officine-2026-12-29-finale6.war`, dans `D:\projet\p3\wars-session-principale\`.
- sha256 : `1f23092ae3ecb39c6c337a964d574e6ac2b4c54bf253f9f7af815f11f51fdde9`
- Code : branche `PRES-/lot-import-reprise-2912`, `6ca9969f0`.
- Remplace la version finale 5. Elle ajoute la reprise de l'historique dans les écrans, l'import des mois repris et la
  correction des 5 F du ticket assurance.
- **Fusionnée dans `integration/recette-2026-10-29` le 29/12** (commit `6ca9969f0`), après la campagne 59.
- **Campagne 59 : 170 tests d'écran, 156 réussis et 14 en échec**, 116 classes de tests unitaires au vert.
  - 11 échecs sont les mêmes qu'à la campagne 58, avant l'import.
  - 3 échecs étaient nouveaux (frais d'expédition, détail qui suit le code CIP, fichiers d'export du grossiste). Rejoués
    un par un juste après, sur la même version : tous au vert (45, 17 et 34 contrôles). Cause de l'échec pendant la
    campagne non trouvée.
- **Import testé avec des fichiers fabriqués seulement.** Essayer un vrai export de l'ancien logiciel sur un poste d'essai
  avant de l'utiliser en officine.

## Installation
1. Sauvegarder la base et garder le WAR actuel.
2. Aucun fichier à copier. Depuis la finale 5, une seule migration, V9.2.2, passe seule au démarrage.
3. Depuis une version plus ancienne, suivre aussi les notices précédentes.
4. Déployer le WAR. Prestige est coupé 3 à 6 minutes.
5. Sur chaque poste, vider le cache du navigateur (Ctrl + F5).

## Reprise de l'historique dans les écrans
- **Où** : les mois de l'ancien logiciel apparaissent dans la balance vente / caisse et son PDF, le récapitulatif
  d'activité, le tableau du pharmacien et la courbe d'accueil.
- **Toujours à part** : une ligne « Repris d'un autre logiciel », puis le total « Prestige + repris ». Les ventes
  Prestige ne sont jamais modifiées.
- **Mois coupé par la période** : il n'est pas compté, et l'écran l'indique. Le prorata se choisit dans « Reprise de
  l'historique ».

## Import des mois repris (nouveau)
Menu « Reprise de l'historique », bouton « Importer un fichier (CSV, Excel, PDF) ».

- **Fichier attendu** : une ligne par mois, avec au moins les titres Mois, CA TTC et Achats TTC. CA HT, nombre de ventes,
  comptant, crédit, marge et TVA sont facultatifs. « Modèle à remplir » donne un fichier prêt à compléter dans Excel.
- **Aperçu d'abord** : rien n'est enregistré avant « Importer », puis « Confirmer ? » dans le même bouton.
- **Mois déjà repris** : l'ancien montant est affiché sous le nouveau. Il n'est remplacé que si vous cochez la ligne.
- **Refusé, avec le motif** : mois en double, mois futur, mois déjà entièrement dans Prestige, montant illisible,
  montant négatif, valeur sans titre de colonne, montants en milliers ou en millions.
- **Total du fichier** : s'il ne correspond pas à la somme des mois lus, une alerte s'affiche et rien n'est coché d'avance.
- **Tout ou rien** : si un collègue modifie un des mois entre l'aperçu et la confirmation, rien n'est enregistré et
  l'écran demande de relire le fichier.
- **Limites** : 10 Mo par fichier, 5 Mo pour un Excel. Un PDF scanné ne peut pas être lu.

## Corrections
- **Ticket assurance** : la part du client imprimée est celle encaissée (l'écart pouvait être de 5 F). Même correction
  pour le reçu certifié, la vente modifiée et l'annulation.
- **Boutons « Confirmer ? »** : après une confirmation annulée, le bouton pouvait se réinitialiser trop tôt et obliger à
  recliquer. Corrigé pour tous les écrans.

## À savoir
- **L'import n'a été essayé qu'avec des fichiers fabriqués.** Avec un vrai export, surtout en PDF, comparer les montants
  avec le document avant de confirmer.
- **Formules Excel** : l'import lit le résultat enregistré dans le fichier. Ouvrir et enregistrer le classeur dans Excel
  avant de l'importer. Dans un ancien fichier .xls, une formule jamais calculée peut être lue comme 0.
- **La reprise n'apparaît pas encore** dans le PDF du récapitulatif, les exports Excel ni le ticket Z.
- **Espèces du ticket Z et de la balance** : ils peuvent différer quand une vente est enregistrée en espèces d'un côté et
  en mobile money de l'autre. Défaut ancien, non corrigé.
- Les points « À savoir » de la finale 5 restent valables.

**Retour à la version finale 5** : les mois repris restent en base, mais ils n'apparaissent plus dans ces écrans.

## Tests
- Import : test d'écran 38/38 sur la base capitale. Fichier, aperçu, base, liste et balance sont comparés, et les données
  d'essai sont retirées à la fin. Les défauts trouvés à la relecture ont été prouvés par des tests avant correction.
- Calculs et lecture des fichiers : 24 tests unitaires sur l'import, 11 sur la reprise, 17 sur la lecture des fichiers
  grossiste, tous verts.
- Relecture par Codex : trois passes sur l'import.
