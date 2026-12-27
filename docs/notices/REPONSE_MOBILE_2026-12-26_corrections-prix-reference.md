Bonjour,

Les corrections 1, 3 et 5 de votre message du 25/12 sont faites. Elles arrivent avec le build du **26/12/2026 à 1 h 30**.
Les routes et les droits ne changent pas.

1. `POST …/ligne/{detailId}/parts` : si une autre assurance passe déjà en premier sur la ligne, la réponse est un 400,
   avec le même motif que `/premier`. Les autres refus (vente close, fonction désactivée) restent ceux de `/premier` seul.
3. `PUT …/ligne/{detailId}/premier` renvoie `parts`, de la même forme que `PUT …/ligne/{detailId}`.
5. Quand le calcul du net échoue, la réponse 200 porte `msgNet` = « Le net à payer n'a pas pu être calculé : relancez son
   calcul. » Il faut alors redemander le net avant d'encaisser. Sans `tierspayants`, le net n'est pas demandé : ni `net` ni
   `msgNet`.

À prévoir : `avant` et `parts` peuvent être des listes vides si le calcul de la répartition échoue. Dans ce cas, n'affichez
pas de montants.

Il n'y a pas de nouvelle capacité. Votre version actuelle continue de fonctionner sans changement.

Merci.
