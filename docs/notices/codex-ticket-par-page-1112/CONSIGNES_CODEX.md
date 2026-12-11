# Contre-verification : nombre de produits par page du ticket de caisse (11/12)

Lecture seule (seul fichier a ecrire : RETOUR_CODEX.md ci-dessous). Commit a relire : `git show HEAD` sur la branche
`PRES-/ticket-produits-par-page-1112`.

Demande de l'utilisateur : « ajouter un parametre "nombre produits par page ticket" ; par defaut 40 ; apres 40 on passe a
la page suivante ». Avant, 40 etait ecrit en dur dans 7 methodes de `GenerateTicketServiceImpl`.

A verifier, en citant fichier:ligne :
1. Les 7 methodes (vente, assurance, depot ; impression, reimpression, cloture) lisent bien le parametre ; aucun 40 de
   decoupage oublie ailleurs (autres tickets, apercu, ImpressionServiceImpl, ConversionTicket, PaginationTicket...).
2. Boucle de decoupage avec une petite valeur (1, 2, 7) : pas d'IndexOutOfBounds, aucun produit perdu ni double, numeros
   « Page k/N » justes. Cas d'une vente dont le nombre de lignes est un multiple exact de n : dernier ticket sans produit
   (totaux seuls) ; ce comportement existait deja avec 40 ? Gravite avec n petit ?
3. `produitsParPage(String)` : valeurs absentes, vides, illisibles, 0, negatives, tres grandes.
4. Migration V8.5.3 : rejouable, sans doublon, type CUSTOMER (visible dans Gestion des parametrages), saisie au crayon
   (ParametresNumeriques), et pas d'ecrasement d'une valeur deja posee.
5. Tests : `ProduitsParPageTicketTest` et `src/test/e2e/support/test-ticket-produits-par-page-1112.js` prouvent-ils la
   regle (rapprochement base / ticket, nombre de tickets, page k/N, remise du parametre) ? Cas manquants ?

Ecris `docs/notices/codex-ticket-par-page-1112/RETOUR_CODEX.md` : pour chaque point, constat, gravite, preuve, et si
c'est introduit ou anterieur.
