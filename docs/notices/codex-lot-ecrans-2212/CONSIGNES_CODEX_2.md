# Seconde contre-verification (lecture seule), apres correction de tes points

Arbre D:/projet/p3/segments-2212, `git diff b42712286..HEAD` (et `9bd68af14..HEAD` pour l'ensemble). Ne modifie rien, ne lance rien.
Ton premier avis : RETOUR_CODEX.md du meme dossier. Corriges : repetition d'Entree, question obsolete (change, load, lecture seule),
focus donne seulement si le choix vient du clavier (click detail 0), fiche verrouillee (FOR UPDATE) avant le traitement.
Ecartes : « Vente » sans report n'envoie pas prixFicheVu (la fiche n'est ni lue ni modifiee par ce choix) ; ancien client sans
prixFicheVu (compatibilite voulue) ; ligne masquee pendant la question (6 s au plus, remesure ensuite).
Dis pour chacun de tes points s'il est clos, et cherche ce que ces corrections cassent : interblocage avec une vente qui se valide
(ordre des verrous t_famille / t_tache_interne), attente de verrou, question retiree trop tot dans modifierTypeVente
(CONFIRMATION_REQUISE : setValue puis armer), double emission. Verdict. En francais, court.
