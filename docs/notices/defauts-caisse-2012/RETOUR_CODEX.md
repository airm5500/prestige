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
