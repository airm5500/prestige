# Ticket de caisse : nombre de produits par page (11/12/2026)

- **Demande de l'utilisateur** : un paramètre « nombre produits par page ticket », 40 par défaut ; au-delà de 40, le ticket passe à la page suivante.
- **Avant** : 40 était écrit en dur dans 7 méthodes de `GenerateTicketServiceImpl`. Il comptait les lignes imprimées : produits, mentions de promotion et de crédit, trait et total.
- **Après** :
  - **Paramètre** : `KEY_TICKET_PRODUITS_PAR_PAGE`, créé à 40 par la migration V8.5.3, de type CUSTOMER. Il se saisit au crayon dans Gestion des paramétrages (`ParametresNumeriques`). Une valeur absente, vide, illisible ou inférieure à 1 vaut 40.
  - **Découpage par produits** (`bornesPages`) : n produits par ticket. Une mention reste sur le ticket de son produit ; le trait et le total vont sur le dernier ticket.
  - **Plus de dernier ticket sans produit** quand le nombre de produits est un multiple de n.
  - **Tickets concernés** : vente au comptant, assurance et dépôt, à l'impression, à la réimpression et à la clôture (les 7 méthodes).

## Tests

| Test | Ancien code (161bbc760) | 1re version (par lignes) | Version finale |
|---|---|---|---|
| `ProduitsParPageTicketTest`, unitaire : paramètre (5 000 tirages, bornes) et découpage (20 000 ventes, 0 à 300 produits, n de 1 à 60, mentions) | Ne compile pas : la fonction n'existe pas | — | 3/3 |
| `test-ticket-produits-par-page-1112.js`, écran, par l'aperçu du ticket : 2 ventes au comptant et 2 en assurance de 63 à 77 lignes ; paramètre absent, 40, 7, 1, 13, 0 et « abc » | 75 réussis, 12 échecs : toujours coupé à 40 | 78/87 : « 7+…+5+0 », dernier ticket vide | **87/87** |
| Tests existants du ticket (`NumeroPageTicketTest`, `PaginationTicketCoherenceTest`, `Ticket*Test`) | — | — | 130/130 |

Le test d'écran contrôle, pour chaque vente et chaque valeur :
- le nombre de tickets ;
- n produits par ticket, sauf sur le dernier ;
- « Page k/N » sous le titre ;
- le rapprochement base / ticket : mêmes produits, même ordre, ni perte ni doublon.

Il remet ensuite le paramètre à l'identique, toutes colonnes comprises.

## Contre-vérification Codex (`RETOUR_CODEX.md`) et reconfirmation

| Point | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1. Les 7 méthodes lisent le paramètre | Conforme | D'accord | — |
| 1 bis. Ancien chemin `/generateTicket` (`Preenregistrement`), encore à 40 | Gravité moyenne, oubli | Seul appelant : `LaborexWorkFlow.onbtncloturevente`, l'ancien écran de vente « dovente ». L'écran de vente actuel passe par `SalesRessource` → `GenerateTicketServiceImpl`. Aucun test en échec | Non modifié (ancien écran) |
| 2. Découpage par lignes et non par produits ; dernier ticket sans produit | Gravité élevée à petite valeur, antérieur | **Confirmé par le test d'écran** (7+…+5+0) | **Corrigé** : découpage par produits |
| 3. Valeurs du paramètre | Conforme ; une très grande valeur supprime le découpage | Voulu : la valeur est choisie par l'officine | — |
| 4. Migration et écran des paramétrages | Conforme | D'accord | — |
| 5. Tests : sortie toujours 0, paramètre mal remis, lignes de même libellé, quantités | Confirmé | D'accord | Corrigé : code de sortie, ligne du paramètre remise à l'identique, lignes lues une fois, quantités relues |
