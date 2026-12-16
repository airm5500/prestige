# Seconde relecture : corrections apres `RETOUR_CODEX.md` (16/12)

Memes regles que `CONSIGNES_CODEX.md` (lecture seule, verrou de domain8, temporaires sous `D:/projet/p3/tmp-codex-1612`).
WAR du commit `e76f22a66` deploye sur domain8 (le code n'a pas change depuis). Diff : `git diff 7a67451c9 81ff0b445` (code et tests). Retour dans `RETOUR_CODEX_2.md`.

## Points reconfirmes, reproduits puis corriges
Test `import-bl/test-association-defaire-cas-1612.js` : 8 echecs sur `7a67451c9`, chaque point joue par l'ecran.
1. Derniere ligne associee : le fichier n'est plus supprime ; il garde les lignes d'origine (`origine`), relues avec
   l'etat des traces (`FileFormaManager.depuisOrigine`).
2. Fenetre perimee : la lecture part des lignes d'origine ; une trace libre reste a traiter avec ses valeurs d'origine
   (ou celles laissees par la fenetre : « Ignore », TVA). L'origine du fichier prime sur celle envoyee par la fenetre.
3. Deux associations du meme produit : rang (`seq`) ; « Defaire » refuse tant qu'une plus recente existe.
4. Onglet perime : version unique (`version`, UUID) envoyee par la fenetre et comparee.
5. Association refusee apres creation du BL (`associerLigne`).
6. Code d'avant repris par un autre produit (CIP, EAN13 ou code article chez le grossiste) : « Defaire » refuse.
7. `reconcilier-ligne` avec une trace introuvable dans la commande : refus ; mise a jour de la trace controlee.

## Points non corriges (a contester)
- Course entre deux commandes sur les codes d'une meme fiche (lecture puis retablissement) : non reproduite par un
  test ; fenetre tres courte ; suspecte.
- Trace « a verifier » envoyee au chemin ordinaire, quantites prises du navigateur : seulement par requete forgee.
- « Creer » : le produit est cree avant le verrou (comportement d'avant).

## A rejouer
Tous les tests de `CONSIGNES_CODEX.md`, plus `test-association-defaire-cas-1612.js`. Verifier en particulier les
dossiers sans `origine` (anciens) et l'import en masse (origine envoyee par la fenetre). Avis final favorable ou
defavorable a la fusion.

## Constat hors de ce travail (ne pas corriger)
La liste des commandes en cours (`OrderServiceImpl.QUERY`, jointure sur `t_order_detail`) ne montre pas une commande
sans ligne : une commande dont toutes les lignes etaient inconnues n'y apparait pas tant qu'aucune n'est associee, et
y disparait si toutes ses associations sont defaites. Dis si cela bloque la fusion.
