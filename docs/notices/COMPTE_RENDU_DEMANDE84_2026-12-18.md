# Compte rendu : demande 84 (emplacement produit, mobile), 18/12/2026

Branche `PRES-/demande84-emplacement-produit` (depuis `integration/recette-2026-10-29`), non fusionnée.
Route `POST v1/fichearticle/produit/update-lite-info`. Migration `V8.8.9__droit_maj_emplacement.sql`.

## Changements
- 84.1 : 401 sans session ; `rayonId` non vide sans `P_MAJ_EMPLACEMENT` (droit actif en base, règle 61) : 403, rien écrit.
  Migration : privilège CUSTOMER actif, donné à tous les rôles (menu mobile sans droit : personne ne perd l'accès).
- 84.2 : produit inconnu, id vide/blanc/absent : 404 « Ce produit n'existe plus. », rien écrit, aucun journal.
- 84.3 : `rayonId` non vide qui n'est pas exactement une zone (ALL, inventé, espace avant/après, casse, accents) :
  400 « Emplacement inconnu. », aucun champ écrit. Vérification par requête native `BINARY` (sous Payara, `em.find`
  avec espace final rend l'entité sous l'identifiant demandé). `setLgZONEGEOID` en double retiré. `rayonId`
  absent/vide/blanc : emplacement inchangé (avant : vidé).
- Contrat 202 et journal `MODIFICATION_FICHE_PRODUIT` inchangés.

## Où la donnée apparaît, et rapprochement
Base (`t_famille.lg_ZONE_GEO_ID`, codes géo, colisage, EAN), réponse de la route, fiche `v1/produit-search/fiche`
(identifiant et libellé d'emplacement, filtre par emplacement), journal `t_event_log` (détail ligne à ligne),
`GET v1/user/droits`. Test : `src/test/e2e/mobile/test-demande84-1712.js` (69 contrôles).

## Règles et cohérence
Ordre des refus, aucune écriture sur refus, identifiant exact, codes géo bruts (null/vide, réserve vide → null,
tronqués à 50, doublons), journal (utilisateur, référence, type). Test : `MajEmplacementLiteInfoCoherenceTest`
(5 000 cas, graine fixe).

## Traces (bilan)
Succès : produit modifié, une ligne de journal, 2 marqueurs `t_journal_mois_modifie`, 2 lignes `t_famille_history`.
Refus 400/403/404 : rien (produit à l'octet, journal, historique, marqueurs). CHECKSUM `t_role_privelege`,
`t_privilege`, `t_zone_geographique` identiques ; aucun autre produit écrit.

## Résultats
- Ancien code (fe02b2dda) : 42/69 (27 échecs attendus) ; avant correctif espaces : 64/69 ; correctif `equals` : 64/69.
- Code final : 69/69 trois fois sur domain4 / clementine. Cohérence : vert ; échouait sur les deux versions précédentes.

## Contre-vérification Codex (3 tours)
Retenus et corrigés (chacun prouvé par un test d'abord en échec) : nettoyage du test trop large, identifiant avec
espaces finaux accepté, codes géo bruts, versions suivies par produit, lien du droit retiré par identifiant, filtres
lus en HTTP 200, journal ligne à ligne, identifiants inconnus tous tirés, requête binaire vérifiée.
Non retenus : course concurrente (suspecté, non reproduit) ; droit désactivé = contrôle levé (règle 61, voulu) ;
droits lus à la connexion (préexistant) ; enregistrement complet de fiche (hors périmètre).

## Remarques
- Clementine : `dt_UPDATED` de 6 produits au 18/12 (incident de remise en état corrigé à la main, valeurs rétablies).
- Sans le droit, 403 passe avant 404/400.
