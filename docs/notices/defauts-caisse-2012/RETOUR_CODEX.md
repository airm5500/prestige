# Retour de la contre-vérification Codex — défauts de caisse préexistants (20/12)

Réponse complète : `codex.log`. Avis général : **favorable**, deux réserves.

| Point | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1. `cloneVente` sans dépôt | Confirmé, correction favorable ; couvre comptant et crédit (même méthode) | D'accord : 12/18 → 18/18 | Corrigé |
| 1. Annulation simple / datée, dépôt agréé | Faux positifs | D'accord | Rien |
| 2. Reste négatif ignoré au Z | Confirmé, correction favorable ; impression, écran, SMS, WhatsApp partagent le calcul | D'accord : 10/12 → 12/12 | Corrigé |
| 2. Contre-écritures du jour, datées, modifications réintroduites au Z | Faux positif (décochées) | D'accord | Rien |
| 2. Mouvement de type 2 : reste négatif compté deux fois après correction | **Confirmé (régression arithmétique)**, aucun producteur ordinaire (imports seulement) | D'accord, reproduit par lecture | **Repris** : type 2 garde l'ancien calcul ; test unitaire ajouté |
| 2. Double comptage du positif au type 2 | Préexistant, occurrence à mesurer | Non prouvé | Proposé à part |
| 3. Crédit soldé gardant un reste | Confirmé, correction favorable ; autres modes inchangés | D'accord : 13/18 → 18/18 | Corrigé |
| 4. `montantRecu < montantPaye` | Confirmé, correction favorable ; aucun écran ne l'envoie légitimement | D'accord : 5/8 → 6/6 | Corrigé |
| 4. Autres incohérences (reçu = payé ≠ règlements, crédit reçu 600 / payé 300, écart de 5 F) | Suspecté (lecture), gravité élevée | Non prouvé | Proposé à part, test d'abord |
| Test du point 4 : tout refus accepté | Faiblesse réelle | D'accord | **Repris** : refus par la bonne règle, sans aucune écriture |
| Libellé « jour J » du test du point 2 (lit J..J+1) | Inexact | D'accord | Libellé corrigé |
| Arrondi 1 135 / 1 134 | Arrondi voulu (≤ 2 F) ; dette −1 F = défaut réel | D'accord sur la distinction | Proposé à part |
| Identifiants fixes, stock partagé des tests | Limites (pas d'exécution concurrente du même test) | D'accord, tests lancés un par un | Rien |

## Point 5 : dette client de −1 F après paiement de la part arrondie (20/12)

Consignes : `CONSIGNES_CODEX_DETTE.md`. Réponse complète : `codex-dette.log`. Avis général : **favorable**, aucun défaut
bloquant ; réserves sur le test.

| Point | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| Plancher dans `detteDiffere` | Bonne cause, bon endroit ; 200 000 cas en mémoire : 80 000 dettes négatives avant, 0 après | D'accord : 22/31 → 31/31, unitaire 2 échecs → vert | Corrigé |
| Autres appelants (comptant différé, dépôt agréé, vente modifiée, règlements) | Couverts ou déjà protégés | D'accord (même `addDiffere` ; vente modifiée déjà plafonnée, ligne de `ctp.setIntPRICERESTE`) | Rien |
| Crédit client perdu par le plancher | Aucun mécanisme légitime ; le payé reste sur le mouvement et la recette | D'accord : mouvement contrôlé par le test (payé = versé) | Rien |
| `DelayedDTO` recalcule le payé à partir du reste | Affiche 1 484 pour 1 485 encaissés | Relu : `montantPaye = part − remise − reste`, affichage seul | Proposé à part |
| Anciennes dettes négatives | À inventorier | Aucune dans la copie locale (comptage seul) | Rien ici |
| Test : somme nulle masquant une ligne absente | Faiblesse réelle | D'accord | **Repris** : une seule ligne active, au prix de la part brute |
| Test : mouvement réduit au reste | Faiblesse réelle | D'accord | **Repris** : reste, payé, réglé, mode |
| Test : remise soustraite à la part assurance | Inexact (sans effet sur les cas sans remise) | D'accord (`partDueParLeClient`) | **Repris** : `int_CUST_PART` seul |
| Test : gestion des différés lue par SQL, pas par l'API | Limite | `/reglement/delayed` ne liste que les clients ayant un règlement | Limite consignée |
| Cas I (551 affiché 550, 1 F dû) | Règle métier à trancher ; ne pas effacer les vrais acomptes | D'accord | Proposé à part |
| Tiers payant : reste de bon négatif possible, `tpnet` sans contrôle de signe | Préexistant, non reproduit | Non prouvé | Proposé à part, test d'abord |
