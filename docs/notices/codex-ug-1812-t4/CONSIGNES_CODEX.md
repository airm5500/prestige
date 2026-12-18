# Contre-vérification, tour 4 : requête TVA des unités gratuites (v4)

Lecture seule, par `git show` sur la branche PRES-/ug-a-partir-activation-1812 (commit 111b6c209 ; le disque peut
changer de branche). Aucun test, aucune écriture en base.
Ton tour 3 : `git show 111b6c209:docs/notices/codex-ug-1812-t3/codex.log`.
Suite donnée au tour 3 :
- lignes hors CA : confirmé par un test qui échoue (vente H, 31/33 sur la v3) ; corrigé : le dénominateur ne compte que
  les lignes comptées (`x.bool_ACCOUNT`) portant des UG ; 33/33 ;
- performance : la table dérivée mesurait 5,5 à 6,5 s sur un an (laborex_v1_db) contre 3 s avant ; remplacée par une
  sous-requête corrélée évaluée pour les seules lignes à UG d'une vente à part enregistrée : 3,4 s, comme la v1 ;
- arrondi par taux (1 F possible sur une vente multi-taux à demi-unité) et UG à 18 % non déduites (Java ne retire la part
  que du taux 0, préexistant) : non corrigés, aucun test ne les prouve sur le chemin réel ; signalés.
Vérifie la v4 : exactitude, NULLIF / division, lignes hors CA, ventes sans part, variantes par jour, coût. Classe :
confirmé, suspecté, faux positif.
