# Contre-verification (lecture seule) : boutons de prix du menu « Taches en attente »

Arbre D:/projet/p3/taches-2212, `git diff 41608073d..HEAD`. Ne modifie rien, ne lance rien, ne lis aucune configuration hors du
depot. Demande : un bouton clair pour garder le prix de la fiche article, a cote de celui qui garde le prix de la vente. Avant : une
coche et une corbeille. Le serveur ne change pas (POST v1/taches-internes/{id}/faite, reporterPrix).
Cherche : clic perdu ou double envoi (cellclick, actioncolumn, confirmation), ligne rafraichie pendant la confirmation, prix nul ou
0, montant mal formate, prix de la fiche affiche different de celui en base, clavier, encodage de l'info-bulle, `renderer` d'une
actioncolumn en ExtJS 4, style qui toucherait un autre ecran, colonnes trop etroites, tests qui ne prouvent pas ce qu'ils disent.
Pour chaque point : gravite, fichier:ligne, scenario precis, introduit ou preexistant. Verdict. En francais.
