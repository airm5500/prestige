# Corrections et comptabilité : synthèse des quatre réflexions

22 décembre 2026. Rien n'est codé. Ce document relie les quatre rapports, montre où ils se contredisent, et réduit leurs 38 questions à une première liste de décisions.

« Suspecté » veut dire : lu dans le code, pas encore prouvé par un test.

## 1. Ce qui est commun aux quatre

- **Rien n'est effacé.** L'opération d'origine reste lisible, la correction s'ajoute et renvoie à elle.
- **Une caisse clôturée ne change plus.** La correction porte la date du jour.
- **Un droit à part, un motif dans une liste, un commentaire obligatoire.**
- **Une deuxième personne** valide les cas à risque.
- **Une correction se voit** sur l'écran, le ticket, le PDF, l'export et dans un état pour le titulaire.

| Sujet | Recommandation du rapport |
|---|---|
| 1. BL | Avant l'entrée en stock : correction directe. Après : un BL rectificatif qui porte la différence |
| 2. Règlement de facture | Écriture inverse du règlement entier, avec « annuler et refaire » en une seule opération |
| 3. Mode de règlement | Caisse ouverte : mode corrigé sur la vente, avec une fiche. Caisse clôturée : correction du jour à côté |
| 4. Comptabilité | Prestige prépare et exporte les écritures, le cabinet garde le bilan. On commence par un brouillon |

## 2. Les contradictions, et comment je propose de les régler

| N° | Point | Ce que disent les rapports | Proposition |
|---|---|---|---|
| C1 | BL déjà payé qui doit baisser | Le 1 garde le paiement et suit une somme à récupérer. Le 2 et un tableau du 4 veulent annuler le règlement d'abord | **Garder le paiement** s'il a vraiment eu lieu, et suivre la somme à récupérer. Annuler seulement un paiement faux. Changement de grossiste d'un BL payé : annuler d'abord |
| C2 | Quand faut-il deux personnes ? | Le 4 veut un même seuil partout. Les 2 et 3 n'en veulent aucun pour les espèces | **Espèces qui baissent : toujours deux personnes, sans seuil.** Le reste : un seuil commun, avec cumul par personne sur 30 jours |
| C3 | « Caisse clôturée » : à quel moment ? | Le 4 attend des caisses *validées*. Le 3 a compté 560 caisses fermées et aucune validée | **À la fermeture par le caissier.** Sinon, aucun mois ne pourrait être clôturé |
| C4 | Un manquant de caisse expliqué deux fois | Les 2 et 3 peuvent chacun expliquer le même manquant. La correction du billetage aussi | **Un seul compteur « déjà expliqué » par caisse**, partagé. Sinon, un même manquant couvrirait deux erreurs, ou un vol |
| C5 | Qui clôture le mois ? | Le 1 : le titulaire, par un bouton. Le 4 : deux personnes. Le 2 n'en parle pas | **Une seule clôture de mois pour tout Prestige**, validée par le titulaire, préparée par une autre personne si elle existe |
| C6 | Titulaire seul | Permis partout, mais avec des mots différents | **Permis au titulaire seulement**, avec la mention « validé par lui-même », relue par le comptable |
| C7 | Preuve d'identité du valideur | Les 1 et 2 redemandent son code personnel. Le 3 note seulement le poste | **Redemander le code partout** |
| C8 | Différence ou version complète ? | Le BL rectificatif montre −45 boîtes. La comptabilité veut l'ancien et le nouveau complets | **Les deux** : le document montre la différence, la fiche garde les deux versions entières |
| C9 | Date d'un achat | Prestige compte l'achat au jour écrit sur le BL. Le 4 veut le jour de réception | **Ne rien changer aux états actuels.** La comptabilité prend le jour de réception, à confirmer par le comptable |

Les délais différents (7 jours pour un mode, 30 jours pour un règlement) ne sont pas une contradiction : un chèque peut revenir impayé après plusieurs semaines.

## 3. Ce qui ne doit pas attendre

**Des protections manquent côté serveur (suspecté).** Elles demandent un compte connecté et un peu de savoir-faire, mais elles rendraient les nouveaux garde-fous inutiles :

- **supprimer un BL déjà entré en stock** : j'ai relu ce code moi-même, il ne vérifie ni le droit, ni l'état du BL. Les boîtes resteraient en stock et la commande pourrait être entrée une seconde fois ;
- modifier l'en-tête, les gratuités ou les lots d'un BL entré ;
- modifier une vente terminée, régler une facture ou annuler un règlement fournisseur : le droit ne semble pas vérifié par le serveur.

**La fonction « ponction ».** Elle retire un montant choisi de certains états, dont celui de TVA. Le rapport 4 conseille de la retirer, et je suis du même avis : un état de TVA différent des ventes est un risque fiscal sérieux pour la pharmacie. À voir avec votre expert-comptable.

## 4. Les décisions à prendre maintenant

Sept réponses suffisent pour commencer. Les autres questions des rapports se poseront au début de chaque lot.

| N° | Question | Choix | Ma recommandation |
|---|---|---|---|
| **S1** | Fermer d'abord les protections manquantes ? | Oui : court, écrans presque inchangés. Non : les garde-fous seraient contournables | **Oui**, en prouvant chaque défaut par un test |
| **S2** | Accepter les règles communes C1 à C9 ? | Oui, ou dire lesquelles changer | **Oui** : les sujets restent cohérents |
| **S3** | Un BL entré en stock se corrige comment ? | Rectificatif ; sur place ; annuler et ressaisir | **Rectificatif** : le mois passé ne bouge pas |
| **S4** | Un règlement de facture s'annule comment ? | Écriture inverse entière ; étiquette « annulé » | **Écriture inverse**, avec « annuler et refaire » |
| **S5** | Le mode de règlement ? | Deux règles selon la caisse ; ou toujours un journal séparé (avis de Codex) | **Deux règles** : l'attendu du soir est juste tout de suite |
| **S6** | Quelle comptabilité ? | Export simple ; journaux scellés ; comptabilité complète | **Viser les journaux scellés**, n'engager que le brouillon |
| **S7** | La « ponction » ? | La garder ; la retirer | **La retirer** |

## 5. L'ordre proposé

| Étape | Contenu | Pourquoi à cette place |
|---|---|---|
| 0 | Protections manquantes côté serveur | Tout le reste s'appuie dessus |
| 1 | Socle commun : fiche de correction, motifs, droits, validation, compteur de manquant, référence de paiement | Évite trois systèmes de trace différents |
| 2 | Mode de règlement, caisse ouverte | Le plus petit, et une erreur courante au comptoir |
| 3 | Annuler, et annuler et refaire un règlement de tiers payant | Fonction absente, déjà demandée par deux messages de Prestige |
| 4 | BL rectificatif | Le plus gros. Touche au stock, au prix moyen et à la dette |
| En parallèle | Journal comptable en brouillon | Il ne fait que lire, il ne gêne rien |

Les défauts suspectés des règlements de groupe sont à prouver avant l'étape 3 : annuler sur un solde faux propagerait l'erreur.

## 6. Les rapports complets

| Sujet | Branche | Dossier dans `docs/notices/` |
|---|---|---|
| 1. BL | `PRES-/reflexion-modification-bl-7a30f9` | `reflexion-modification-bl-2212` |
| 2. Règlement | `PRES-/reflexion-annulation-reglement-e08b83` | `reflexion-annulation-reglement-2212` |
| 3. Mode | `PRES-/reflexion-mode-reglement-444641` | `reflexion-mode-reglement-2212` |
| 4. Comptabilité | `PRES-/reflexion-comptabilite-942c32` | `reflexion-comptabilite-2212` |
