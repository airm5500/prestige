# Contre-vérification par Codex : création du détail sans boîte de message (06/12/2026, 3e passage)

Décision de l'utilisateur du 06/12, en réponse à ton point 3 du 2e passage (« `add.js` : d'autres refus serveur ouvrent
encore une boîte de message ») : **« Oui, sans boîte »**. Tout refus de la création du détail (« Créer le détail »,
mode `decondition` de `add.js`) s'écrit dans la fenêtre ; aucune boîte de message ne s'ouvre.

Tu contre-vérifies **en lecture seule** : aucun test d'écran lancé, aucune écriture en base, aucun commit. Retour dans
`RETOUR_CODEX.md`, dans ce dossier.

## Ce qui est à vérifier

- Branche `PRES-/gestion-details`, dernier commit de ce passage (voir `git log -3`). Diff :
  `git diff 8776690c6 -- src/main/webapp/general/app/view/configmanagement/famille/action/add.js src/test/e2e/details/test-creation-detail-durcie-0412.js`.
- Changements de `add.js` :
  - zone `messageCreationDetail` (displayfield, texte encodé) sous la contenance, et méthode `messageCreationDetail(texte)` ;
  - `onbtnsave` : en création du détail, les refus « prix d'achat > prix de vente », seuils de réserve, désignation
    vide et « champs obligatoires » s'écrivent dans la zone ; hors création du détail, la boîte d'origine est gardée ;
  - `onCreateDetailProduit` : refus du serveur écrit mot pour mot ; échec HTTP écrit avec le seul code (la page
    renvoyée n'est plus affichée) ;
  - contenance ≤ 1 validée par Entrée : cause sous le champ (avant : boîte « Valeur incorrecte »), y compris en
    modification d'une boîte déjà détaillée (champ facultatif).
- Test : `test-creation-detail-durcie-0412.js`, cas 1b, 3, 3b, 3c, 3d. Sur l'ancien `add.js` : 24/32 (les 8 nouvelles
  vérifications échouent) ; sur le nouveau : 32/32.

## Questions précises

1. Reste-t-il, en création du détail, un chemin qui ouvre une boîte de message (ou `alert`) après « Enregistrer » ou
   Entrée ? Cite le fichier et la ligne.
2. Hors création du détail (création et modification ordinaires d'un article), le comportement est-il strictement
   inchangé ? En particulier : `refuser()` avec et sans fonction de rappel, `else if` ajouté avant la boîte « champs
   obligatoires », touche Entrée dans la contenance en modification.
3. La zone est-elle toujours vidée avant une nouvelle tentative, et un ancien message peut-il rester affiché après une
   réussite (la fenêtre se ferme) ou après un autre refus ?
4. Le texte est-il rendu littéralement (pas d'HTML interprété), et la zone est-elle à l'écran à 1280×600 ?
5. Le test prouve-t-il chaque point (boîte ouverte puis refermée aussitôt comptée, texte mot pour mot, aucune requête
   pour les refus locaux, aucune fiche) ? Quel faux code passerait encore ?

Pour chaque point : constat, gravité, preuve (fichier:ligne), test qui le montrerait.
