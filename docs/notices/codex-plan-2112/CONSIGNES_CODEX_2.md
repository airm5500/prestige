# Seconde passe : corrections apres ton premier retour (lecture seule)

Lis `RETOUR_CODEX.md` (ton premier avis) puis `diff-2.patch` (corrections). Ne modifie rien.

Verifie, point par point, que chaque anomalie introduite est bien levee, sans nouvelle regression :
1. droits et statuts du bon de controle (`visiblePourControle`, comparer aux deux listes d'origine : ventes en attente = ses ventes sans SHOW_VENTE ; ventes a un depot = en plus le meme emplacement sans SHOW_ALL_ACTIVITY) ;
2. filtre RH limite a l'onglet Employes et a son PDF (`comptesActifs`) : equipes, badges, absences, borne, terminal inchanges ;
3. membres desactives gardes quand un groupe est modifie ;
4. colonne d'impression deplacee dans la grille des depots ;
5. logo du second mode : `setWidth(36)` / `setWidth(undefined)`, regles CSS `position: static`, retour au bouton generique ;
6. tests renforces.

Points volontairement laisses : colonne 0/1 de Tedis (question posee a l'utilisateur), limite de 500 conversations, `onload` tardif de l'icone (preexistants, a lister).

Rends : verdict bloquant ou non, puis la liste des points restants (gravite, fichier:ligne, scenario). En francais.
