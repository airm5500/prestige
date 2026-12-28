# Prestige : version finale du 28/12/2026

- Fichier : `prestige-officine-2026-12-28-finale.war`, dans `D:\projet\p3\wars-session-principale\`.
- sha256 : `3deddc6dd2d4c1ad51d4acd3577ccf92f4ea540172f0c0bcf11ebafc4cd7bcaf`
- Code : branche `integration/recette-2026-10-29`, `ad819d742`.
- Remplace la version du 27/12 et les versions d'essai du 28/12 (essai, essai2, essai3, essai4).

## Installation
1. Sauvegarder la base et garder le WAR actuel.
2. Aucun fichier à copier depuis la version du 27/12 ou une version d'essai du 28/12. Depuis une version plus ancienne,
   suivre aussi les notices précédentes.
3. Déployer le WAR. Les migrations (jusqu'à V9.2.0) passent toutes seules au démarrage.
4. Sur chaque poste, vider le cache du navigateur (Ctrl + F5).
5. Extranet Tedis : ouvrir « Extranets grossistes », onglet « Sessions », et vérifier la connexion.

## Nouveautés

### Achats et stock
- **Extranet Tedis** : connexion, listes et fichiers de BL lus sur le nouveau site.
- **BL importés** : la TVA est calculée avec les taux du fichier du grossiste. À la création du BL, les fiches au taux
  différent sont mises à jour. **Une commande importée avant la 3e version d'essai doit être supprimée puis réimportée.**
- **Commande en cours** : colonne TVA visible et corrigeable.
- **BL à TVA incohérente** : bouton dans l'état de contrôle des achats, alerte au tableau de bord et tâche.
- **État de réapprovisionnement** : feuille de rangement par emplacement, après l'entrée en stock et depuis « Etat de
  contrôle Achats ».
- **Sous seuil, à décider** : nouvelle suggestion par grossiste, sélection de toutes les pages, filtre par raison, délai
  réglable.
- **Saisir une rupture** : fenêtre par grossiste, avec impression.
- **Livré non facturé** : onglet « Constats » et quantités retournées. Trace seulement : ni stock ni montant.
- **État de stock** : bouton « Masquer le stock », pour l'écran et l'impression.
- **Articles désactivés** : filtre sur le stock, PDF et Excel.
- **Produit au détail** : il suit le code CIP de sa boîte, et sa TVA s'il avait le même taux.

### Vente et caisse
- **Mobile money** : 4 derniers caractères de la transaction. Désactivé par défaut.
- **Ventes terminées** : repère des ventes scindées visible, et bouton « Réimpressions » (qui, combien de fois).
- **Ticket Z** : envoi aux numéros du titulaire, aperçu PDF avec deux caissiers par ligne.
- **Accueil** : bulles « Nouvelle vente » et accès rapide, selon les droits.
- **Liste des avoirs** : nom et numéro du client.

### Impressions
- Nouveaux PDF en bleu léger, pour économiser l'encre.
- Les anciennes impressions s'ouvrent plus vite : leur modèle n'est plus reconstruit à chaque clic.

## Réglages
| Fonction | Réglage |
|---|---|
| Code mobile money | `KEY_CODE_TRANSACTION_MOBILE` à 1 : la saisie devient obligatoire |
| Délai des produits sous seuil | `KEY_SOUS_SEUIL_JOURS` : 15 par défaut, de 0 à 365 |
| Ticket Z au titulaire | identification de l'officine, « WhatsApp du titulaire » ; plusieurs numéros séparés par « ; » |
| Notifications des tâches | privilège `P_NOTIFICATION_TACHES` |
| Réimpressions | privilège `P_CONTROLE_DUPLICATAS`, déjà donné aux profils administrateur et pharmacien |

## À savoir
- Le total HT d'une facture peut différer d'1 F de l'ancien PDF : HT + TVA donne maintenant toujours le TTC.
- La liste des ventes aux dépôts s'arrête à 20 000 lignes, avec un avertissement imprimé.
- Le proforma Word et le bon de livraison du proforma gardent l'ancienne présentation.
- Le code mobile money n'est pas demandé pour la clôture d'une vente dépôt, ni pour le règlement d'un différé ou d'une
  facture.
- Sur un écran de 600 points de haut, une vente en mobile money demande de faire défiler pour atteindre « Terminer ».
- **Défaut ancien, non corrigé** : dans « Visualisation de la caisse », quand une recherche ne trouve aucun mouvement, le
  total de la recherche précédente reste affiché en bas.
- « Évaluation des Offres de Prix » s'ouvre toujours avec une erreur du serveur, comme avant.

## Tests
| Contrôle | Résultat |
|---|---|
| Tests unitaires, suite entière | 4 023 lancés, aucun échec, 15 sautés |
| Campagne 55, sur le résultat fusionné (base plaque) | 136 tests réussis, 16 en échec |
| dont 4 échecs nouveaux | 3 défauts des tests eux-mêmes et 1 connexion à la base refusée par le poste ; les 4 passent une fois rejoués |
| dont 12 échecs anciens | déjà présents dans la campagne 54 |
| Relectures par Codex | la fusion : aucune anomalie ; les tests corrigés : 2 remarques, non retenues |

La campagne couvre environ 150 tests sur les quelque 1 300 existants. L'écran Tedis a été testé dans sa branche, contre un
faux site ; son code est identique ici.
