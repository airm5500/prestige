# Contre-vérification : quatre défauts de caisse préexistants, confirmés et corrigés le 20/12

Tu relis en **lecture seule**. N'écris rien, ne lance aucune commande qui modifie un fichier ou une base. Réponds en
français, point par point, en citant fichier et ligne.

Dossier : `D:\projet\p3\prestige\.claude\worktrees\suspicious-gagarin-fe0945` (branche `PRES-/defauts-caisse-2012`,
partie de `fusion-2012`). Diff complet : `git diff fusion-2012...HEAD`.

Ces quatre défauts sont ceux que tu as toi-même soupçonnés le 20/12 (`docs/notices/codex-icone-differe-2012/codex.log`,
sections 2.2, 2.3 et 3, sur la branche `claude/new-session-xm8ptu`). Chacun a été prouvé par un test d'API qui
échoue sur `fusion-2012` (domaine 6, base `laborex_v1_db`), puis corrigé.

## Tests qui les prouvent (dossier `src/test/e2e/caisse/`, outils dans `defauts-caisse-2012-commun.js`)

| Point | Test e2e (API de l'écran) | Résultat sur `fusion-2012` | Test unitaire |
|---|---|---|---|
| 1. Vente en dépôt modifiée | `test-modif-vente-depot-2012.js` | 12/18 : contre-écriture sans dépôt ; officine CA −8 550, différé −5 485 ; dépôt CA +12 825 au lieu de +4 275 | aucun (entité) |
| 2. Ticket Z, annulation à J+1 | `test-ticketz-annulation-lendemain-2012.js` | 10/12 : J+1 Z 0 / balance −16 050 ; J..J+1 Z 16 050 / balance 0 | `TicketZDiffereAnnulationTest` |
| 3. Crédit réglé en entier en différé | `test-credit-differe-solde-2012.js` | 13/18 : 600 versés sur 600, reste 600, dette 0 ; balance +2 475 au lieu de +1 275 | `CreditPartageCoherenceTest` |
| 4. montantRecu < montantPaye | `test-montants-incoherents-cloture-2012.js` | 5/8 : 2 620 et 1 570 de différé fictif, aucune dette | `ClotureMontantsTest` |

Les tests unitaires ont d'abord été écrits contre les calculs isolés sans changement de comportement (commit
`c8f6029b8`) : six échecs, témoins verts.

## Corrections (commit suivant)

1. `SalesServiceImpl.cloneVente` : `newVente.setEmplacementVente(tp.getEmplacementVente())`, comme l'annulation simple.
2. `GenerateTicketServiceImpl.differeEspeces` (extrait de `computeVenteTicketZDataByUser`, branche espèces) : le reste
   compte s'il est **non nul** (et non plus seulement positif).
3. `SalesServiceImpl.partageCredit` (extrait de `addTransaction`, vente à crédit) : versement ≥ part client →
   reste 0.
4. `SalesServiceImpl.controleMontantsCloture` : refus si `montantRecu < montantPaye`.

## À vérifier

- Chaque correction est-elle la bonne cause, au bon endroit, et complète ? Y a-t-il un autre chemin qui garde le même
  défaut (par exemple : annulation datée, vente en dépôt « agréée », modification d'une vente à crédit en dépôt,
  autres calculs du ticket Z — impression, envoi SMS/WhatsApp, `computeVenteTicketZDataByUser` pour d'autres modes —,
  autres appelants de `addTransaction`) ?
- **Régressions** :
  - point 2 : un mouvement à reste négatif peut-il entrer dans le Z hors de l'annulation un autre jour (contre-écritures
    du jour même, des modifications, des annulations datées : sont-elles bien `checked = false` et exclues) ? Le cas
    `typeMvtCaisseId = 2` (double addition déjà soupçonnée) est-il aggravé ?
  - point 4 : un écran ou une application (vente, vente en dépôt, dépôt, assurance, mobile, ticket monnaie, points de
    fidélité, chèque / virement / carte) peut-il envoyer légitimement `montantRecu < montantPaye` et être refusé à
    tort ? Cite les fichiers JavaScript et Java.
  - point 3 : un mode autre que 1 et 4 change-t-il de comportement ?
- Faiblesses des tests (données posées en SQL : la vente « de la veille » du point 2 est ramenée à J−1 par SQL ;
  cas couverts, montants, témoins, nettoyage).
- Les écarts d'arrondi observés en passant (part client affichée 1 135, enregistrée 1 134 ; dette −1 F) : défaut réel
  ou attendu ? Ne le corrige pas, dis seulement ce que tu en penses.

## Réponse attendue

Un tableau : point, avis (confirmé / suspecté / faux positif), fichier:ligne, gravité, test qui le prouverait. Puis
un verdict par correction : favorable ou non, et pourquoi.
