# Contre-vérification Codex : tableau de bord du chargé de commande en sous-menu (plan du 11/12, point 1)

Retour de l'utilisateur (11/12) : « je ne l'ai pas demandé en onglet mais en sous menu de gestion des commandes ».
Branche `PRES-/plan1112-tdb-sous-menu`, tirée de `integration/recette-2026-10-29` (5b0354009).

Changements :
- `V8.5.6__sous_menu_tableau_bord_commande.sql` : entrée `t_sous_menu` (menu 6, composant `tableaubordcommande`,
  libellé « Tableau de bord commande », 25 caractères au plus, droit `P_CEC_TDB_COMMANDE` déjà donné par V8.5.4) ;
  description du droit mise à jour ;
- `CommandesEnCours.js` : onglet retiré ; `PharmaMlResource.droits` : indicateur `tdbCommande` retiré ;
- `app.js` (vue chargée), `metro-icones.js` (icône), `correctifs-affichage.js` (déclaration) ;
- tests `commande/test-tableau-bord-commande-1112.js` et `retours/test-commandes-onglets.js`.

À faire, en lecture seule :
1. Migration : rejouable, longueurs des colonnes (`str_VALUE` varchar(100)), ordre Flyway, droit inchangé (personne ne
   gagne ni ne perd d'accès).
2. L'écran ouvert par le menu (hors de l'onglet) : titre, défilement, préférence, dates, ne dépend-il pas du conteneur ?
3. Reste-t-il une référence à l'onglet (JS, Java, tests, aide) ?
4. Les tests jouent-ils vraiment le clic dans le volet, avec et sans le droit ?

Retour attendu dans `RETOUR_CODEX_4.md` : constat, endroit (fichier:ligne), gravité, confirmé ou suspecté.
