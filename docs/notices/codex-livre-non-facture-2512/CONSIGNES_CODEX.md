# Contre-verification : livre non facture (25/12)

Lecture seule. Branche PRES-/livre-non-facture-2512, a comparer a 52fca0b26 (`git diff 52fca0b26 HEAD -- src`).
Lire d'abord docs/notices/LIVRE_NON_FACTURE_2026-12-25.md et CLAUDE.md.

Regles decidees par le pharmacien :
1. les boites livrees non facturees entrent en stock et peuvent etre vendues avant la facture ;
2. le montant du BL (HT, TVA, TTC, du au grossiste) les exclut ;
3. prix facture different : corriger la ligne et la valeur du stock, jamais les ventes deja faites ;
4. reprise par le grossiste : seulement les boites en stock, message clair, stock jamais negatif, pas d'avoir ;
5. facture recue un autre mois : montant et TVA comptes au mois de la facture (BL de regularisation sans ligne).

A verifier, avec fichier:ligne et scenario concret pour chaque point :
- tous les lecteurs de t_bon_livraison / t_bon_livraison_detail (etats, controle des achats, pointage, reglements
  fournisseurs, comptabilite, statistiques, API mobiles, valorisation, prix moyens, annulation, import) face a un BL
  sans ligne et face a un BL dont la somme des lignes depasse le HT ;
- toutes les autres voies qui creent, modifient, suppriment ou cloturent un BL ou ses lignes ouvertes (suppression du BL,
  quantite modifiee, entree en stock partielle, retour ligne par ligne d'une boite jamais facturee : avoir demande a tort) ;
- concurrence (deux factures, facture + reprise, vente pendant la reprise), double envoi, transactions, verrous ;
- annulation d'une facture puis d'une autre sur le meme produit, prix change entre-temps ; retour a l'etat exact ;
- droits, requetes SQL, arrondis, migration rejouable et bases differentes (collations) ;
- ecran : etats perimes, double clic, lignes de plusieurs pages, ergonomie.
Ne signaler que des defauts reels, classes par gravite, en separant ce qui est introduit de ce qui existait.
