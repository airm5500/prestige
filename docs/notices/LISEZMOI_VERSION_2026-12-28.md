# Prestige : version d'essai du 28/12/2026

**État : version d'essai. Campagne 54 terminée : un seul échec nouveau (ticket Z), test adapté et à rejouer. Pas encore
fusionnée : ne pas installer en production.**

- Fichier : `prestige-officine-2026-12-28-essai.war`, dans `D:\projet\p3\wars-session-principale\`.
- sha256 : `35c5664eb440d6213630e65128402bca2a4727e431a640940ae95a4f5fe0737b`
- Contenu : tout ce que contient `integration/recette-2026-10-29` (version du 27/12), plus la suite du plan du 27/12.
- Code : branche `PRES-/suite-plan-2712`, `1e2c38c1e`. Pas encore fusionnée dans integration.
- **Absent** : le nouveau site Tedis, encore à l'essai dans une branche séparée. Avec cette version, la connexion à
  l'extranet Tedis échoue (« Formulaire de connexion introuvable »).

## Ce qui change (numéros du plan ; le point 7 n'existe pas)
2. **Rapports PDF** : nouvelle présentation en bleu léger, sans aplat foncé, pour économiser l'encre. Sont concernés :
   inventaire, suggestions, retour fournisseur, proforma, avoirs, ventes aux dépôts, caisses, bordereaux, clients,
   tiers payants, articles, articles non vendus, périmés et réserve.
3. **Mobile money** : 4 derniers caractères du numéro de transaction à la vente. **Désactivé par défaut.**
4. **Liste Articles Désactivés** : filtre sur le stock, PDF et Excel.
5. **Notifications des tâches** : un privilège décide qui les voit. Les messages entre collègues ne changent pas.
6. **Livré non facturé** : onglet « Constats », ce qui a été remis au grossiste. Trace seulement : ni stock ni montant.
8. **Bulle d'accès rapide** (mouvement de caisse, ventes terminées, clôture de caisse) et bouton « Nouvelle vente »,
   selon les droits de chacun.
9. **Ventes terminées** : bouton « Réimpressions », pour savoir qui réimprime des tickets et combien de fois.
10. **Ticket Z** : envoi aux numéros du titulaire, et aperçu PDF propre au ticket Z.
11. **Commande en cours** : colonne TVA visible et corrigeable pendant la saisie.

En plus : la **liste des avoirs** montre le nom et le numéro du client.

Le point 1 (suggestion réserve ou rayon sur mobile) ne concerne pas cette version : document envoyé à la session mobile.

## Réglages à faire pour essayer
| Fonction | Réglage |
|---|---|
| 4 derniers caractères mobile money | paramètre `KEY_CODE_TRANSACTION_MOBILE` à 1 : la saisie devient obligatoire |
| Ticket Z au titulaire | identification de l'officine, champ « WhatsApp du titulaire » ; plusieurs numéros séparés par « ; » |
| Notifications des tâches | privilège `P_NOTIFICATION_TACHES`, déjà donné aux profils qui ont le menu des tâches ; à retirer au besoin |
| Réimpressions | privilège `P_CONTROLE_DUPLICATAS`, déjà donné aux profils administrateur et pharmacien |

## Installation
1. Sauvegarder la base et garder le WAR actuel.
2. Depuis la version du 27/12 : aucun fichier à copier. Depuis une version plus ancienne : suivre aussi les notices
   précédentes.
3. Déployer le WAR. Les migrations V9.1.3 à V9.1.6 passent toutes seules au démarrage.
4. Dans le navigateur, vider le cache (Ctrl + F5).

## À savoir sur les nouveaux PDF
- Le total HT d'une facture peut différer d'1 F de l'ancien : HT + TVA donne maintenant toujours le TTC.
- L'ancienne suggestion pouvait n'imprimer qu'une partie des lignes et couper les codes longs ; ce n'est plus le cas.
- La liste des ventes aux dépôts s'arrête à 20 000 lignes, avec un avertissement imprimé.
- Le proforma Word et le bon de livraison du proforma gardent l'ancienne présentation.

## Limite connue
- Le code mobile money n'est pas demandé pour la clôture d'une vente dépôt, ni pour le règlement d'un différé ou d'une
  facture.

## Tests
- Tests unitaires : 3 989, aucun échec, 15 ignorés, avant les dernières corrections de la liste des avoirs. Les
  102 classes de la campagne 54 sont vertes sur la version finale.
- Campagne 54 (base plaque) : terminée le 28/12 à 3 h 39. Échecs déjà présents à la campagne 53, sauf
  `caisse/test-ticketz.js`, qui suivait l'ancien parcours. Elle couvre une partie seulement des quelque 1 300 fichiers de test. Cette
  notice sera complétée avec son résultat.
