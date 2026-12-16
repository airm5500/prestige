# Troisieme contre-verification : quantite dans la suggestion de commande (lecture seule)

Depot : D:/projet/p3/qte-vide-1612. Relire `git diff HEAD~1..HEAD` (retours precedents : codex.log et codex2.log du
meme dossier). Ne rien modifier, ne lancer aucun test, aucune base, ne pas ouvrir D:\CONF.

Corrections des deux defauts de la seconde relecture, prouves par le test e2e (H1, H3 : echec avant, 60/60 apres) :
- drapeau _qteParEntree retire sur 'canceledit' de la colonne QTE ;
- texte tape garde sur 'keyup' (Me_Window._brutQte, remis a undefined sur 'beforeedit' de la colonne QTE) ; dans
  'edit', un texte qui n'est pas un entier (/^\d+$/) ramene la grille a la valeur d'origine.

A verifier : justesse, cas oublies (collage a la souris sans keyup, autre colonne en edition entre-temps, beforeedit
non emis), regression sur Entree, Tab, clic ailleurs, autres colonnes. Pour chaque point : fichier, ligne, prouve ou
suppose, test. Reponse en francais.
