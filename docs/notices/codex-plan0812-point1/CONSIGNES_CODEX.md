# Contre-vérification Codex : plan du 08/12, point 1 (inventaire dans l'historique de la fiche, valeurs en gras)

Tu contre-vérifies **en lecture seule** : aucun test lancé, aucune écriture en base ni dans le dépôt, aucun commit,
n'ouvre pas `D:\CONF`. Réponds en français ; ta réponse finale est le contenu de `RETOUR_CODEX.md` (ce dossier).

Branche `PRES-/plan0812-point1-historique-inventaire` : `git diff d791dc7ab...HEAD`.

## Besoin validé par l'utilisateur

- « J'ai fait un inventaire, je ne le vois pas dans la liste » (historique de la fiche article).
- Les inventaires passés ne sont pas repris.
- Rien n'est écrit pendant la clôture (écriture différée, après validation).
- Une ligne par produit inventorié : stock théorique → compté, écart signé, n° de l'inventaire.
- Valeurs avant ET après en gras dans l'historique.

## Ce qui a changé

- `JournalInventaire` : textes (description ≤ 2000 caractères, détail « Stock rayon|réserve : avant X → après Y »).
- `JournalInventaireService` (`@Stateless`, `@Asynchronous`, `REQUIRES_NEW`) : lit les lignes retenues
  (`bool_INVENTAIRE=1`) d'un inventaire `is_Closed`, écrit une ligne `t_event_log` par ligne (typeLog IVENTAIRE,
  `str_MODULE_CONCERN` = n° d'inventaire, `str_TYPE_LOG` = fiche), par paquets de 200, sans doublon (NOT EXISTS).
- `CommandeServiceImpl.cloturerInvetaire` : appel après `suivi.terminer(true)`, échec journalisé en WARNING.
- `HistoriqueFiche`, `HistoriqueFicheExport`, `HistoriqueFiche.js` : type Inventaire, description en tête
  (`avecQuoi`), valeurs avant/après en `<b>`.
- Tests : `JournalInventaireCoherenceTest` (20 000 cas), `HistoriqueFicheCoherenceTest`,
  `HistoriqueFichePeriodeExportCoherenceTest`, e2e `src/test/e2e/stock/test-historique-inventaire-0812.js`.

## Questions (pour chaque point : fichier et ligne, introduit ou préexistant, gravité, test qui le prouverait)

1. L'appel asynchrone part-il bien **après** la validation de la transaction de clôture (transaction gérée par le
   bean, `userTransaction`) ? Peut-il lire un état non validé, ou partir alors que la clôture a échoué ?
2. Doublons : double clic, deux clôtures concurrentes, rejeu : la garde NOT EXISTS suffit-elle ? Fenêtre de course ?
3. Volumes : inventaire de 10 000+ lignes : mémoire, durée, taille des requêtes, verrous sur `t_event_log`,
   effet sur la clôture elle-même (délai, pool de connexions).
4. Exactitude : théorique = `int_NUMBER_INIT`, compté = `int_NUMBER` ; réserve vs rayon (`str_TYPE`) ;
   lignes non retenues exclues ; même fiche dans deux inventaires ; fiche supprimée.
5. Historique et exports (écran, Excel, CSV, PDF) : ordre, texte, échappement HTML du nom d'inventaire (XSS), gras.
6. Régressions possibles sur les autres types de l'historique (ModificationBl, création, etc.).
7. Les tests prouvent-ils ce qu'ils annoncent (oracles indépendants, nettoyage, faux code qui passerait encore) ?
8. Toute autre erreur : sécurité, règles de `CLAUDE.md`, textes.

Retour : liste numérotée ; chaque point classé confirmé, suspecté ou remarque.
