# Contre-vérification Codex (10/12) : listes déroulantes Laboratoire et Gamme affichées en texte

Tu relis et tu **rejoues les tests**, sans modifier ni le code ni le dépôt, aucun commit, pas de `D:\CONF`, aucune
colonne nominative. Réponds en français ; ta réponse finale est le contenu de `RETOUR_CODEX.md` (ce dossier).

Commit à relire : `git show HEAD` (branche `PRES-/listes-libelles-html-1012`, partie de
`origin/integration/recette-2026-10-29`).

## Défaut
La liste ouverte des champs « Laboratoire » et « Gamme » rendait le libellé en HTML (une balise créée au lieu du
texte). Écrans : « Stats produits / labo », « Stats produits / gamme », fiche article (`famille/action/add.js`, création
et modification). Correction : `listConfig.getInnerTpl` renvoie `'{' + champ + ':htmlEncode}'`.

## Test à rejouer (domain7 réservé pour toi, déjà déployé avec ce commit ; un seul test à la fois)
```
export NODE_PATH=D:/outils-e2e/node_modules PLAYWRIGHT_BROWSERS_PATH=D:/pw-browsers BASE=http://localhost:14090/prestige PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain7 E2E_CAPTURES=0
node src/test/e2e/laboratoires/test-listes-libelles-html-1012.js
```
Après le test : aucune ligne `ZZE2E LH` dans `laboratoire` ni `gamme_produit`.

## Questions (fichier et ligne, introduit ou préexistant, gravité, test qui le prouverait)
1. La correction est-elle juste et complète sur ces trois écrans (liste, champ après choix, identifiant transmis,
   recherche à la frappe, élément « Tous », fiche ouverte en modification sur un produit qui a déjà un laboratoire) ?
2. Effets de bord : double encodage, caractères `&`, apostrophes, accents.
3. Autres listes de laboratoires ou gammes non couvertes (cite-les, sans les corriger).
4. Le test prouve-t-il ce qu'il annonce ?

Retour : résultat du test rejoué, puis liste numérotée ; chaque point classé confirmé, suspecté ou remarque.
