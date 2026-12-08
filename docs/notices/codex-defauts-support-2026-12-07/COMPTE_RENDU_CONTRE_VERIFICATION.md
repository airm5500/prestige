# Défauts A, B, C du support de capitale : contre-vérification Codex (08/12)

Codex a relu le commit `ae5b1df69` en lecture seule ; son retour complet est dans `RETOUR_CODEX.md`.
Chaque point a été reconfirmé dans le code. Seuls les points prouvés par un test qui échoue ont été corrigés.

| Point | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1 (C) | Confirmé : l'alerte « MariaDB ne répond pas » part dès le 1er échec, régression introduite | **Confirmé** : `premiereAlerte` ne regardait pas le compte des échecs | `PoolAlerteCoherenceTest.baseInjoignableUneSeuleMinuteSansAlerte` et l'oracle tiré au hasard : 2 échecs avant la correction, 6/6 après | `PoolReparation.alerter` : une seule alerte par incident, à partir du 2e échec consécutif |
| 2 (C) | Remarque : le test rejoue une copie de la boucle | Juste, ce n'est pas un défaut | Le bilan e2e compte maintenant `occurrences = 1` pendant une coupure réelle de 3 min | Aucune |
| 3 (C) | Suspecté : chevauchement de deux vérifications | Non prouvé : un seul déclencheur (minuteur) | — | Aucune, reste suspecté |
| 4 (B/C) | Confirmé : un échec d'écriture absorbé retire l'incident de la file | Défaut **préexistant**, hors du changement | — | Aucune ici (suite possible) |
| 5 (B/C) | Confirmé : la file en mémoire est perdue au redémarrage du domaine | **Préexistant**, conception de la file | — | Aucune ici (suite possible) |
| 6 (B) | Confirmé : même poste et même jour, la ligne garde le 1er niveau et le 1er détail | **Préexistant** : règle de regroupement du journal | — | Aucune ici |
| 7, 8 (B) | Remarques de compatibilité : `WATCHDOG [poste]`, recherche, exports | Lecteurs compatibles (recherche en `LIKE`) | Export Excel relu dans l'e2e | Aucune |
| 9 (B) | Confirmé : le téléchargement `{id}/log` exige le fichier local | **Préexistant** | — | Aucune ici |
| 10 (B) | Remarque : le test unitaire ne passe pas par la base | Juste | Couvert par l'e2e (écriture, relecture, export) | Aucune |
| 11 (B/C) | Confirmé : le nettoyage de l'e2e efface par motif de jour, toutes caisses confondues | **Confirmé** dans le test | — | L'e2e cible le code du poste, ne retire que les identifiants qu'il a créés, vérifie que les autres lignes restent, s'arrête si la précondition échoue |
| 12 (A) | Suspecté : `HorlogeVeille.etatActuel()` reste transactionnel | **Non reproduit** : cache expiré (6,5 s), avec et sans session, `etat` et `public` répondent 200 | `test-horloge-base-coupee-0712.js`, 8/8 | Aucune, reste suspecté |
| 13 (A/B) | Remarque : les e2e remettent le port 3306 et non la valeur initiale | Juste | — | Les deux e2e lisent le port initial sur le domaine, le remettent et vérifient la remise |

## Résultats après correction (domain10, laborex_v1_db)

- Tests unitaires `job.*`, `Support*`, `Horloge*` : 150 tests, 0 échec.
- `test-horloge-base-coupee-0712.js` : 8/8.
- `test-incident-pool-poste-0712.js` : 15/15.
  - Bilan : une seule ligne et une seule occurrence pour la coupure.
  - Rapprochement : la base et l'export montrent le même poste, la même heure et le même détail.
  - Nettoyage : seules les lignes créées par le test sont retirées.
