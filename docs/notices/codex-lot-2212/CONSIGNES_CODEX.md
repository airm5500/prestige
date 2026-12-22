# Contre-verification (lecture seule) : fusion du lot du 22/12

Arbre : D:/projet/p3/fusion-1112, HEAD c7741a642 = integration 4ed97a21f + PRES-/plan-2112 + PRES-/ajout-allege-2212 +
PRES-/demarrage-sans-base-2212. Chaque branche a deja ete relue seule ; ici, seulement leur COMBINAISON.
Ne modifie rien, ne lance rien, ne lis aucune configuration hors du depot. Diff : `git -C D:/projet/p3/fusion-1112 diff 4ed97a21f HEAD`.

1. `src/main/webapp/general/app/controller/VenteCtr.js` (seul fichier touche par deux branches) : l'icone du second mode de
   paiement et les suspensions de mise en page de l'ajout allege se genent-elles ? une suspension jamais levee, une icone
   dimensionnee avant la mise en page, un rappel perdu ?
2. Code Java demarrage sans base face aux services modifies par le plan : ordre de demarrage, injection, transaction.
3. Rien de perdu dans la fusion : chaque ajout des trois branches est present dans HEAD.
Pour chaque point : gravite, fichier:ligne, scenario concret. Verdict bloquant ou non. En francais.
