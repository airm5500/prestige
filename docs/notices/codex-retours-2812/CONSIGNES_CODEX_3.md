# Relecture 3 : TVA du fichier d'un BL importe (lecture seule)

Demande : « Creer BL » calcule la TVA avec les taux du fichier importe du grossiste ; la fiche d'un produit du BL est mise a
ce taux s'il differe et s'il est present dans le fichier, sans regression.

Lire les deux derniers commits de la branche (`git show HEAD`, `git show HEAD~1`) et le code qu'ils touchent.
Regles voulues :
- le taux de chaque ligne du fichier va dans `ligne_import_grossiste.taux_tva` (tous les modeles, et import en masse) ;
  ligne d'unites gratuites, taux illisible ou absent : NULL ;
- taux contradictoires pour un produit, ou taux inconnu de Prestige : la fiche fait foi ;
- l'import seul ne change aucune fiche ; la creation du bon (ecran, lot, mobile) met les fiches a jour dans sa transaction,
  avec leur trace ; le produit au detail suit s'il avait le meme taux que la boite ;
- un taux corrige a la main dans la commande prime sur le fichier ;
- une commande sans fichier : rien ne change.

Chercher : regressions (imports, numerotation des parametres SQL, creation du bon, verrous et interblocages, donnees perimees
du cache, ecriture sur d'autres colonnes de la fiche), calculs faux, cas oublies, defauts d'ecran (hauteur de la fenetre,
texte coupe), faiblesses du test `src/test/e2e/suite2712/test-tva-fichier-bl-2812.js`. Second commit : bandeau du ticket
monnaie de l'ecran de vente (`majBandeauMonnaie`, `montrerBandeauMonnaie`).

Pour chaque point : fichier et ligne, scenario concret, gravite, introduit ou preexistant, test qui le prouverait. Ne rien
modifier. Repondre en francais.
