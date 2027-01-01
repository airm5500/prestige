# Contre-verification : finale 8 + fusion de produits (lecture seule)
Ne modifie aucun fichier. Reponds en francais, liste numerotee ; pour chaque point : confirme / suspecte / ecarte,
fichier:ligne, gravite, scenario precis et test qui le prouverait. Termine par FUSIONNABLE ou NON FUSIONNABLE.
Branche PRES-/lot-fusion-3112 = finale 8 (2c7a03ad5) + PRES-/fusion-article-3112 (74f9eea8b), sans conflit.
Lis `git diff 2c7a03ad5..HEAD -- src/main`. Le retour precedent est
docs/notices/codex-fusion-produits-1312/RETOUR_CODEX_4.md ; notice : docs/notices/NOTICE_FUSION_PRODUITS.md.
Verifie surtout :
1. les corrections du dernier commit 74f9eea8b (points 1 a 4 du retour 4) : completes, sans faux refus ni regression
   pour les produits jamais fusionnes ;
2. la rencontre avec ce qu'apporte la finale 8 : annulation d'un BL refusee si retour fournisseur, annulation d'un BL
   d'une fiche absorbee, rattrapage d'UG, etat de reappro, vente depot ;
3. concurrence : vente, entree en stock ou ajustement simultanes a une fusion ou a son annulation (verrous, stock perdu) ;
4. droit P_FUSION_PRODUIT controle cote serveur sur chaque route, limite d'emplacement ;
5. la migration V9.2.4 sur une base de pharmacie qui n'a jamais eu la fusion : duree sur une grosse table hmvtproduit,
   rejeu, structure stricte.
