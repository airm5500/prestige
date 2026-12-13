# Contre-verification : travaux d'inventaire, Check emplacement, edition de controle des BL (12-13/12)

Branche `PRES-/inventaire-travaux-1212`, diff `origin/integration/recette-2026-10-29..HEAD`. Tu ne modifies aucun
fichier, tu n'ecris dans aucune base, tu ne lances aucun test d'ecran (un seul test a la fois sur le poste) : lecture
du code et tests unitaires seulement. Ne lis aucune colonne nominative ; n'ouvre pas `D:\CONF\LABOREX\CONF`.

## A relire
- `editInventaireManager.js` : combo emplacement (minChars 2, doRawQuery qui replie sous 2 lettres, onKeyUp F1-F12,
  F3), colonne « Compte » (bool_COMPTE), designation (une ligne, infobulle, htmlEncode), prix rouge (CSS), fleches
  haut/bas (selectionnerSaisie), alerte de quantite au-dessus, F4 / bouton : `ecarts/nombre` puis aucun PDF si 0.
- `InventaireRessource.java` : `ligneDetailInventaire` (NULL toleres), `bool_COMPTE`, `GET ecarts/nombre` (memes
  filtres que l'edition des ecarts ?), `libelleEmplacement`, nom de fichier.
- `EcartsInventaire.java`, `ws_generate_pdf.jsp` (segment `_Total` / `_<emplacement>` du nom de fichier).
- `InventaireServiceImpl.java` : « Tous » seulement si la recherche est vide.
- Check emplacement : boutons de filtre par statut.
- `EditionControleBl.java`, `EtatControlBonService(Impl)`, `EtatControlBonResource.java` (`GET controle/pdf?ids=`),
  `EtatControleManager.js` (colonne CONTR., bouton « Contrôle des BL », bandeau si rien n'est coche).

## A chercher
Regressions de la saisie d'inventaire (ecran deja lent : 6 800 lignes ; aucune requete de plus par page) ;
divergence entre `ecarts/nombre` et l'edition reelle (cas ou on n'imprime pas alors qu'il y a des ecarts : filtre
famille, grossiste, utilisateur, reserve) ; injection SQL ou XSS (designation, nom d'emplacement dans le nom de
fichier, ids du PDF) ; droits (401 sans session) ; PDF multi-BL : ordre, totaux, BL d'un autre client ; tests trop
laches.

## A rejouer
- `mvn -o -q test -Dtest=InventaireLigneDetailCoherenceTest,EditionControleBlCoherenceTest,EcartsInventaireNomEtNombreTest`
  (JDK 11 : `C:\Program Files\AdoptOpenJDK\jdk-11.0.9.101-hotspot`).

## Retour
Dans `RETOUR_CODEX.md` (meme dossier) ou dans ta reponse : pour chaque point, gravite, introduit ou preexistant,
emplacement precis, et le test qui le prouverait.
