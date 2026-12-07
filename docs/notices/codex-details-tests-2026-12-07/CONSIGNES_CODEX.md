# Contre-vérification par Codex : correction du 3e passage et nouveaux tests des détails (07/12/2026, 4e passage)

Tu contre-vérifies **en lecture seule** : aucun test lancé, aucune écriture en base, aucun commit, n'ouvre pas
`D:\CONF`. Retour dans `RETOUR_CODEX.md`, dans ce dossier (ta réponse finale en est le contenu).

## Ce qui est à vérifier (branche `PRES-/gestion-details`)

1. `50a0838a0` : correction de ton point 3 du 3e passage (`add.js` : la zone de refus est vidée avant le contrôle de la
   contenance, au clic et par Entrée) et test durci (cas 1 compteur, 3b, 3e, 3f). `git show 50a0838a0`.
2. `6ff66f2e7` : aides de bilan communes `src/test/e2e/details/commun-deconditionnement.js` (stocks NULL, suggestions
   existantes, contenu des notifications, mouvements du jour réécrits à l'identique à cause du déclencheur
   `t_mouvement_before_update`, `fermer()`), nouveau test `test-bilan-commun-0712.js`.
3. `4bfda7100` : `test-creation-serie-0412.js` (journal MyISAM de l'étape 8, stocks des boîtes en valeur,
   `lock_wait_timeout`), `test-creation-detail-durcie-0412.js` (4a emplacement secondaire par un dépôt et un
   utilisateur d'essai, 3g seuils de réserve, compteur de toute écriture hors `support/rum`, absence de fiche par CIP),
   tri des notifications dans `releve()`.
4. Compte rendu : fin de `docs/notices/codex-details-correctifs-2026-12-06/CORRECTIONS.md` (section « Suite du 07/12 »).

## Questions précises

1. La correction `50a0838a0` laisse-t-elle un cas où un ancien refus reste affiché, ou en efface-t-elle un à tort ?
   Change-t-elle quoi que ce soit hors création du détail ?
2. Les aides communes modifiées peuvent-elles fausser un bilan (faux vert ou faux rouge), ou laisser des traces en base
   (réécriture d'un mouvement : colonnes oubliées, clés étrangères, déclencheurs à l'insertion, écriture concurrente) ?
3. Le nettoyage de chaque test retire-t-il exactement ce que le test a créé, ni plus ni moins (dépôt et utilisateur
   d'essai et leurs traces, journal MyISAM et déclencheurs, stocks des boîtes remis), y compris après une exception ?
4. Chaque nouveau contrôle prouve-t-il ce qu'il annonce ? Quel faux code passerait encore ? En particulier : le journal
   de l'étape 8, le cas 4a (le refus tient-il bien à l'emplacement ?), le compteur d'écritures, le tri des
   notifications.
5. Le compte rendu dit-il vrai par rapport au code et aux commits ?

Pour chaque point : constat, gravité, preuve (fichier:ligne), test qui le montrerait.
