# Contre-vérification, tour 3 : requête TVA des unités gratuites

Lecture seule ; lis par `git show HEAD` et `git show HEAD:<chemin>` sur la branche PRES-/ug-a-partir-activation-1812
(le disque peut changer de branche). Aucun test, aucune écriture en base.
Ton tour 2 : `git show HEAD:docs/notices/codex-ug-bons-1812/codex.log` ; reconfirmation : `.../RECONFIRMATION.md`.
Changement : `TVAS_SQL` (BalanceServiceImpl) déduit par ligne `d.int_UG*d.int_PRICE_UNITAIR*m.montantttcug/ugv.totUg`, où
`ugv` = somme des UG des lignes de la vente (sous-requête bornée par ?2/?3), le tout arrondi par groupe (taux, jour).
Vérifie : exactitude (somme des taux = part enregistrée pour une vente mono-taux et multi-taux), arrondis (ROUND par
groupe, longValue côté Java), division par zéro, vente avec part enregistrée mais aucune UG de ligne, lignes hors CA,
variante par jour (`{byDay}`, `{groupByDay}`), `{indexDate}`, `{tvaVnoOnly}`, paramètres positionnels ?2/?3 réutilisés,
performance de la sous-requête. Le test passe 33/33 (31/33 sur la version précédente). Classe : confirmé, suspecté, faux positif.
