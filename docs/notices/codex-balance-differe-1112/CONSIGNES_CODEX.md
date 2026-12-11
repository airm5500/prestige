# Contre-verification : differe clients en face du TOTAL CAISSE (balance vente caisse, PDF)

Lecture seule. Commit a relire : le dernier de la branche `PRES-/balance-differe-1112` (`git show HEAD`).

Demande de l'utilisateur (11/12) : dans le PDF de la balance vente caisse, mettre « Différé clients (ventes à crédit) »
en face de « TOTAL CAISSE », pour ne garder qu'une seule ligne.

A verifier, en citant fichier et ligne :
1. `EditionBalance.lignes` : le differe est en colonnes c3/c4 de la ligne TOTAL CAISSE ; cas sans total caisse ;
   cas sans differe ; aucune autre ligne perdue ni doublee.
2. Le gabarit `src/main/resources/reports/balance_vente_caisse.jrxml` affiche bien c3/c4 dans la section RESUME, sur
   la ligne en gras (style conditionnel `total`) : le differe sera aussi en gras et sur fond bleu ; est-ce lisible ?
3. Autres lecteurs de ces lignes (export Excel, ecran, autre rapport) qui attendraient le differe sur sa propre ligne
   (chercher `LIBELLE_DIFFERE_CLIENT`, `differeClientCredit`, `EditionBalance.lignes`).
4. Le test `BalanceCreditCaisseCoherenceTest` : prouve-t-il la regle (meme montant que la vue, une seule fois) ?

Ecris ton retour dans `docs/notices/codex-balance-differe-1112/RETOUR_CODEX.md` : pour chaque point, constat,
gravite, preuve (fichier:ligne), et si c'est un defaut introduit ou anterieur. Ne modifie aucun autre fichier.
