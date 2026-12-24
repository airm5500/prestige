# « Créer une facture » : ne facturer que ce qui est coché et affiché (24/12)

Suite de `AUDIT_FILTRES_JSP_REST_2026-12-24.md`. Branche `PRES-/facture-selection-2412`, non fusionnée, au-dessus de
`PRES-/audit-filtres-jsp-rest-2412`. Test : `src/test/e2e/facturation/test-facture-selection-2412.js`.

## Défauts prouvés par le vrai écran, puis corrigés
| Cas | Geste | Avant | Après |
|---|---|---|---|
| 1 | Massive : « Tous », deux décochés, « Tous » décoché, un coché | 6 organismes facturés | 1 |
| 3 | Massive : un coché, « Tous » coché puis décoché, un autre coché | 2 organismes facturés | 1 |
| 9c | Massive : case cochée, aller-retour de mode, autre case | 2 cases affichées, 1 envoyée | cases = envoi |
| 4, 4b | Période, type ou mode changé sans relancer la liste | facture sur les champs, pas sur la liste | liste affichée |
| 4c, 4d | Idem par bons et par groupes | idem | idem |
| 5 | Bon à 00:00:00 | affiché, jamais facturé | affiché et facturé |
| 5 | Bon à 23:59:30 | facturé, jamais affiché | affiché et facturé |
| 6 | Par bons : recherche, puis « Tous » | 4 bons facturés pour 1 affiché | 1 |
| 7 | Par groupe : recherche, puis « Tous » | 3 organismes facturés pour 1 affiché | 1 |
| 8, 8b | Case cochée puis décochée, puis « Tous » | un élément coché à l'écran, non facturé | tout ce qui est coché |
| 10, 10b | Par bons : organisme ou période changé après une case | bon devenu invisible encore facturé | non |
| 11 | Par bons ou groupes : date « Au » effacée | liste jusqu'à aujourd'hui, facture limitée au jour « Du » (règle de la JSP perdue au passage en REST) | jusqu'à aujourd'hui |
| 12 | Réponse des bons reçue après un retour en massive (défaut de la 1re version de cette correction) | 2 cases, 1 envoyée | cases = envoi |
| 13 | Fenêtre fermée avant la réponse des bons (défaut de la 2e version de cette correction) | erreur JavaScript | aucune |
| 1re case | Massive : première case cochée après l'ouverture de Prestige | erreur JavaScript | aucune |

Le cas 2 (« Tous » moins deux) était déjà juste. Les cas 10 à 13 viennent de Codex.

## Règles
- La facture suit la dernière liste affichée (période, type, organisme, groupe, recherche), pas les champs modifiés depuis.
- « Tous sélectionner » : toutes les pages de la liste affichée, moins les cases décochées.
- Cocher ou décocher « Tous » remet les choix à zéro ; changer de mode aussi.
- Les cases cochées pendant plusieurs recherches s'ajoutent, dans les trois modes (règle d'origine, cas 10c) : cocher A,
  chercher B, cocher B, facture A et B, même si A n'est plus à l'écran. Codex y voit un défaut ; règle gardée, à trancher.
- Par bons, elles sont abandonnées si l'organisme ou la période change.

## Points de Codex
Trois passes. Il a rejoué lui-même les quatre tests d’écran (100 sur 100), puis le test de sélection après chaque
correction (62 sur 62, 66 sur 66). La garde du cas 13, ajoutée après sa troisième passe, est prouvée par le test seul.

| Point | Reconfirmation | Suite |
|---|---|---|
| F1 sélection devenue invisible | exact par bons (organisme, période) ; entre deux recherches, le cumul est la règle d'origine | prouvé (10, 10b), corrigé ; cumul à trancher |
| F4 groupe zéro avec recherche | non accessible : l'écran revient à la première liste | rien changé |
| F2 critères des bons différents (ligne non close, « sans bon ») | exact, préexistant ; 0 ligne non close et 1 « sans bon » dans `capitale` | suspecté, règle à confirmer |
| F3 organisme désactivé d'un groupe : affiché, puis écarté par « Tous » | exact à la lecture, préexistant ; 1 bon dans `capitale` | suspecté |
| F5 | même cas que F1 : seuls les bons de la période affichée sont facturés | sans suite |
| F6 case remise par préfixe | aucun identifiant n'est le début d'un autre dans `capitale` | sans suite |
| F7 pages sans ordre fixe | exact, préexistant | suspecté |
| F8 première liste sans dates | liste vide, rien à facturer | sans suite |
| F9 numéro groupé avec ou sans année selon le choix | exact, préexistant, seulement si la numérotation annuelle est active | suspecté |
| F11 anciennes JSP | plus appelées par cet écran | sans suite |
| T1, T2 tests | bilan passé d'une somme à une empreinte ligne par ligne ; propriété des factures : heure, jour d'essai et verrou | renforcé |

## Tests
- Rapprochement : cases et lignes affichées = factures = détails = base (organismes, montants, dossiers, bons).
- Cohérence : `SelectionFactureCoherenceTest`, 10 000 tirages à graine fixe.
- Bilan : factures, détails, groupes, statut et reste de chaque bon, encours de chaque compte, identiques après retrait.
- Ergonomie : aucun ajout visible ; boutons et disposition rejoués à 1366 x 700 et 1600 x 900.
- À inscrire dans `catalogue.js` : `facturation/test-facture-selection-2412.js` (environ 4 min).
