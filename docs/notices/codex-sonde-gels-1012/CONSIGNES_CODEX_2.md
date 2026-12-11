# Contre-verification par Codex : operations lentes de la vente (11/12)

Relecture en lecture seule de `git diff 401d8b316..HEAD` sur la branche `PRES-/sonde-gels-integree-d1373c`. Ne rien
modifier, ne rien ecrire en base, ne lancer ni serveur ni test d'ecran. Rendre l'avis dans la reponse.

Demande : mesurer, du geste (Entree, Suppr ou clic) a l'ecran a jour, l'ajout de produit, la suppression, la
modification de quantite ou de prix, le calcul du net, la mise en attente (seuil 1 s) et la validation (2 s), avec la
part du serveur et celle du navigateur ; rien de la vente (produit, quantite, montant) au serveur.

Chercher : action mal reconnue ou comptee deux fois ; geste attribue a tort (appel lance sans geste, plusieurs appels
pour un geste) ; part serveur / navigateur fausse ; fuite d'une donnee de vente ; cout ajoute a chaque appel ; tests
qui passeraient a tort (`support/test-sonde-gels-1012.js` partie D, `SondeGelsJournalTest.operationsGardeesParActionConnueSeulement`).
Pour chaque point : fichier et ligne, introduit ou preexistant, gravite, test qui le prouverait. Repondre en francais.
