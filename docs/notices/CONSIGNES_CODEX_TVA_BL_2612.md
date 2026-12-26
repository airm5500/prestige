# Relecture : controle de la TVA des bons de livraison (26/12)
Lecture seule. Relis `git diff HEAD` et les fichiers non suivis (`git status`). Ne lance ni construction, ni test, ni ecriture en base.
Fichiers : rest/service/tva/ControleTvaBl, MemoireRecapTva ; rest/service/impl/ControleTvaBlService, OrderServiceImpl.creerBonLivraison,
EtatControlBonServiceImpl.updateBon ; CommandeRessource, StatistiqueTvaRessource ; V9.1.0 ; ControleTva.js, action/add.js, action/edit.js, RecapTva.js ; tests.
Attendu :
1. TVA attendue = somme quantite facturee x PAF x taux ; tolerance 100 F + 10 %. Base commandee ou recue selon le HT du bon (frais exclus, livre non facture, UG, BLV PharmaML).
2. Refus seulement si l'appel annonce `controleTva` et si KEY_CONTROLE_TVA_BL = 1 ; garder exige une raison ; trace en base et journal.
3. Aucune regression : mobile, creation en lot, parametre 0, numero semblable, frais, double clic.
4. Recap : liste des bons a verifier et Excel, chargee a part ; edition = chiffres de l'ecran (session, meme annee, emplacement, utilisateur, 10 min).
Cherche : regressions, erreurs de calcul, transaction, concurrence, etats de fenetre incoherents, XSS, droits, erreurs SQL, tests qui ne prouvent rien.
Pour chaque point : fichier:ligne, scenario concret, gravite, introduit ou preexistant. Reponds en francais, sans point de style.
