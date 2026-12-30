# Contre-verification Codex 3 : classement des mouvements de reserve d'une fusion annulee

Lecture seule : ne modifie aucun fichier.

## Changement relu
- `src/main/java/rest/service/impl/fusion/FusionProduitService.java` (diff non commite, `git diff`) : a l'annulation d'une
  fusion, chaque mouvement de reserve inverse (t_mouvement_reserve, AJUSTEMENT origine FUSION) porte dans
  `lg_MOUVEMENT_SOURCE_ID` l'identifiant du mouvement de la fusion qu'il defait, fiche par fiche
  (`mouvementReserveFusion`).
- Lecteur : `ReserveServiceImpl` (filtre Annulation ANNULATION / ANNULE / NORMAL, export Excel de l'historique).
- Test : `src/test/e2e/stock/test-fusion-reserve-annulation-1312.js` (4/15 sur l'ancien code, 15/15 apres).

## A verifier
1. Le bon mouvement est-il retrouve (meme fiche, meme horodatage de fusion, non deja defait) ? Cas de deux fusions
   dans la meme seconde, de fusions en chaine, d'une fiche cible de plusieurs fusions.
2. Fusion annulee = « Annule », mouvement inverse = « ANNULATION », fusion gardee = normal, mention « (fusion) » partout,
   ecran = Excel = base.
3. Aucune regression : annulation isolee toujours refusee dans l'ecran des reserves, suivi complet et reserve a une date
   inchanges (l'ecart apres - avant ne depend pas du lien).
4. Rejoue les tests si possible (e2e cites, tests de fusion 1312, `ReserveHistoriqueJsonTest`) ; sinon dis-le.

Reponds en francais, liste numerotee, avec pour chaque point : confirme / suspecte / ecarte, fichier:ligne.
