# Relecture 3 : corrections issues de RETOUR_CODEX_2.md (lecture seule)

Branche `PRES-/cautions-recap-tva-2412`. A relire : `git diff HEAD -- src` et les fichiers non suivis de `src`.

Ce qui a change :
- `SalesServiceImpl` : ordre unique des verrous (vente, vente d'origine, cautions triees par identifiant, compteur du
  jour) par `verrouillerCautions` ; a la modification d'une vente sous caution, l'ancienne part revient a la caution
  (`clonePreenregistrementTp`), l'encours n'est plus touche, la contre-ecriture porte la caution (`cloneVente`).
- `RecapTvaServiceImpl` : TVA deductible bornee a la fin du mois en cours.
- Tests : `test-caution-verrous-modification-2512.js` (deterministe), `RecapTvaMoisTest`, cas F de
  `test-recap-tva-2412.js`.

Constats deja etablis :
- Point 10 ecarte : une requete en erreur, ou coupee par le delai du pool, annule la transaction ; l'ecran affiche une
  erreur et aucun PDF n'est produit. Aucun code change.
- Connu, non corrige : a la modification, le net est calcule sur le solde restant, sans l'ancienne part, qui n'est
  rendue qu'a la cloture ; l'annulation simple d'une vente sous caution retire aussi sa part de l'encours.
- Hors perimetre (decision de l'utilisateur) : `computeFlagedAmount`, `FLAGED_AMOUNT`, `montantToRemove`.

A chercher : un chemin qui prend encore ces verrous dans un autre ordre ; un `refresh` de caution apres une ecriture non
envoyee en base (ecriture perdue) ; une vente ordinaire sans caution qui verrouillerait ou lirait davantage ; une part
rendue deux fois ou jamais (cloture au comptant d'une copie, changement de client ou d'organisme, refus en cours de
route) ; un lecteur de `caution_id` fausse par la contre-ecriture.
Pour chaque point : fichier et ligne, scenario precis, gravite, introduit ou preexistant. Ne rien modifier.
