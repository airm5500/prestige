# Contre-vérification n° 2 : opérations futures de l'horloge

Lecture seule. Branche PRES-/horloge-index-createdat-1912, diff avec 0422f57cd (commit le plus récent de la branche).

Suite de ta première relecture (codex.log du même dossier). Ton point 2.2 (« Liste et export de caisse : suspecté »)
a été mesuré et confirmé : avec l'index sur createdAt seul, la requête de comptage de ListCaisseServiceImpl sur un mois
passait de `range indexMvtEmplCreatedAt` à `ref indexMvtEmplCreatedAt` (tout l'emplacement : 22 → 37 ms, page
0 → 20 ms, total par règlement 3 → 39 ms sur plaque). L'index et la migration V8.9.1 sont donc retirés.

Nouvelle correction, dans `HorlogeService.etat` uniquement : liste des emplacements
(`SELECT DISTINCT lg_EMPLACEMENT_ID FROM mvttransaction`, lue par saut d'index), puis un comptage par emplacement
(`... WHERE lg_EMPLACEMENT_ID = ?1 AND createdAt > ?2 AND typeTransaction <> ?3`), sommé.

Test : `src/test/e2e/perf/test-horloge-operations-futures-1912.js` (tes points 4.2, 4.3, 4.4 et 4.6 y sont repris).

À vérifier :
1. Résultat identique à l'ancienne requête dans tous les cas (lg_EMPLACEMENT_ID NULL possible ? emplacement absent
   de t_emplacement ? beaucoup d'emplacements ?), exceptions et transaction (méthode, EntityManager).
2. Plans : la liste des emplacements et chaque comptage évitent-ils un parcours complet sur une grosse base, avec un
   ou plusieurs emplacements ? Paramètres liés : le pilote JDBC envoie-t-il des valeurs que l'optimiseur voit ?
3. Plus aucun effet sur les autres requêtes (aucune migration, aucun index).
4. Solidité du test : contrôle des requêtes réellement envoyées (journal général activé puis remis à son état),
   emplacement d'essai créé puis retiré, nettoyage limité, 300 bornes au hasard.

Réponds par point : confirmé / suspecté / faux positif, avec la ligne citée.
