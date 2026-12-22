# Demarrage sans base (Tenena, 21/12) : bilan

Branche `PRES-/demarrage-sans-base-2212`, non fusionnee.

- Application prete en 271 s au lieu de 299 s quand la base manque ; etape du pilotage 0,019 s au lieu de 18 s ;
  journal d'environ 1 Mo au lieu de 35,7 Mo ; reprise seule en 5 min environ.
- Construction complete : 3731 tests, aucun echec.
- Point bloquant de la 2e passe de Codex (lecture en echec du repere d'horloge) : corrige en 3c1d8b3ec, teste.

Points non bloquants laisses, releves par Codex : base qui tombe dans les 5 s apres un controle reussi ; compteur
partage entre appelants ; rattrapage concurrent pris pour un succes ; le test de coupure peut accepter une photographie
de trop ; detail d'un mois annule ecrit dans des transactions separees.

Pilotage (`test-pilotage-a-suivre-progressif`) : 8/8 au calme ; echecs seulement poste charge ou juste apres un deploiement
(5 s au lieu de 1,5 s) ; second passage de suite : 7/8, le calcul etait deja en cache (condition de depart du test).
