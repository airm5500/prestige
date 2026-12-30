# Contre-verification Codex 4 : fusion de produits remise a jour sur la version du 30/12

Lecture seule : ne modifie aucun fichier. Reponds en francais, liste numerotee ; pour chaque point : confirme / suspecte /
ecarte, fichier:ligne, gravite, et le test qui le prouverait.

## Contexte
Branche PRES-/fusion-article-3112 = origin/PRES-/rattrapage-ug-3012 (62101de6a) + les commits de la fusion de produits
repris tels quels + le dernier commit (remise a jour). Relis `git diff 62101de6a..HEAD`, surtout le dernier commit.

## Changements de la remise a jour
1. Types de mouvement de la fusion decales de 15-18 a 16-19 (le 15 est « UG RATTRAPEE », V9.2.3) :
   `FusionProduitService` (constantes, requete d'annulation), `ProduitServiceImpl` (deux switch : le 15 reste avec
   l'entree en stock), `CumulMouvements` (cas par defaut), `validateur/invariants-base.js` (17 et 19 en hausse, 16 et 18
   en baisse, 15 juge a part), tests.
2. Migration V8.6.1 renommee V9.2.4 ; ids 16-19 ; reprise des bases d'essai de la premiere version (mouvements de
   fusion decales, du plus haut au plus bas, seulement si le 15 s'appelle encore FUSION SORTIE ; 15 rendu a UG
   RATTRAPEE). Aucune migration existante modifiee.
3. Tables liees au produit ajoutees depuis le 13/12 : refus de la fusion si la fiche a absorber porte un rattrapage
   d'UG non annule, des boites livrees non facturees en attente, une ligne de mise a jour rapide de la reserve a
   valider, une suggestion de reserve a traiter ou en cours. Rien de refuse cote fiche gardee : la fusion ne change
   pas le prix moyen, le rejeu (RattrapageUgService.rendrePrixMoyen, LivreNonFactureService.recalculerPrixMoyen)
   resterait juste. Les autres tables (taches internes, prix non reportes, desactivation des invendus, constats de
   livraison, reservation et explication des BL, controle TVA, reprise de l'historique, lignes d'import) restent a la
   fiche absorbee comme historique.

## A verifier
- Reste-t-il un endroit qui lit les types 15 a 18 comme fusion, ou qui confond 15 et fusion (ecrans, exports, etats,
  stock a une date, tableaux de bord, validateur) ?
- La migration V9.2.4 : base neuve, base de la version 30/12 sans fusion, base d'essai de la premiere version ;
  rejouable ; ordre des UPDATE ; cle etrangere de hmvtproduit vers typemvtproduit.
- Les quatre refus : bonnes conditions (statuts reels, quantite restante du livre non facture), faux refus possibles.
- Fiche gardee avec rattrapage ou livre non facture : la fusion fausse-t-elle vraiment rien au rejeu du prix moyen
  (stock lu, boites presentes, ordre des mouvements, mouvements 17 dans la meme seconde) ? Sinon, scenario precis.
- Toute autre table liee au produit oubliee (releve-les dans les migrations depuis V8.5.7).
- Rejoue les tests si tu peux (src/test/e2e/stock/test-fusion-*.js, achats/test-rattrapage-ug-3012.js, tests
  unitaires Fusion*, RattrapageUg*, LivreNonFacture*) ; sinon dis-le.
