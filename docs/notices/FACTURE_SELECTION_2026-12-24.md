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
| 14 | Fenêtre fermée puis rouverte par bons, réponse tardive de la première | bon coché à l'écran, non envoyé | envoyé |
| 15 | Groupe A, puis groupe B, réponse tardive de A | liste de A, organisme de B envoyé avec le groupe A | liste et envoi de B |
| 16 | Massive : deux recherches par Entrée, réponse tardive de la première | liste de la première, case disparue mais envoyée | dernière recherche |
| 17 | « Tous » coché, fenêtre fermée avant la réponse (trois modes) | erreur JavaScript | aucune |
| 18, 18b | Réponse tardive de la liste d'ouverture | « Rechercher » : demande ignorée ; massive : cases masquées | liste demandée ; cases gardées |
| 19 | Massive, puis « Par groupes » sans choisir de groupe | cases visibles et cochables, mais toute la liste facturée | aucune case |
| 19b | Menu des colonnes : afficher les cases hors sélection massive | idem | colonne absente du menu |
| 1re case | Massive : première case cochée après l'ouverture de Prestige | erreur JavaScript | aucune |

Le cas 2 (« Tous » moins deux) était déjà juste. Les cas 10 à 13 et 18 à 19b viennent de Codex.

## Règles
- La facture suit la dernière liste affichée (période, type, organisme, groupe, recherche), pas les champs modifiés depuis.
- « Tous sélectionner » : toutes les pages de la liste affichée, moins les cases décochées.
- Cocher ou décocher « Tous » remet les choix à zéro ; changer de mode aussi.
- Les cases cochées pendant plusieurs recherches s'ajoutent, dans les trois modes (règle d'origine, cas 10c) : cocher A,
  chercher B, cocher B, facture A et B, même si A n'est plus à l'écran. Codex y voyait un défaut ;
  règle confirmée par l'utilisateur le 24/12, tenue par les cas 10c, 10d et 10e.
- Par bons, elles sont abandonnées si l'organisme ou la période change.

- La réponse d'une demande dépassée, ou d'une fenêtre fermée, n'est pas lue (une seule règle, dans
  `retenirFiltresAffiches`, pour les trois listes).

- Les cases ne sont affichées qu'en sélection massive, par bons et par groupe : ailleurs, toute la liste est facturée.

## Données exigées par le test
Bons clos, non facturés, non annulés, des 200 jours avant la dernière vente :
- un jour à 5-12 organismes ;
- un organisme et un jour à 4-10 bons, avec 3 références différentes ; un autre organisme ce jour-là ; un jour antérieur ;
- un groupe et un jour à 3 organismes actifs ; un autre groupe avec des bons, sur n'importe quel jour.

Le premier contrôle du test nomme ce qui manque.

## Points de Codex
Six passes. Il a rejoué lui-même les quatre tests d'écran (100 sur 100), puis le test de sélection après chaque
correction. Il a trouvé les cas 10 à 13 et 18 à 19b ; la dernière passe ne relève aucun défaut introduit. Elle a joué
90 contrôles sur 91 : le cas 19b échouait par un geste faux du test, corrigé ensuite et prouvé avant / après sans Codex.

| Point | Reconfirmation | Suite |
|---|---|---|
| F1 sélection devenue invisible | exact par bons (organisme, période) ; entre deux recherches, le cumul est la règle d'origine | prouvé (10, 10b), corrigé ; cumul confirmé par l'utilisateur |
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
- Bilan : factures, détails, groupes, statut et reste de chaque bon, encours de tous les liens et de tous les organismes,
  identiques après retrait. Le test remet les encours, que la facturation recalcule pour tout l'organisme.
- Ergonomie : aucun ajout visible ; boutons et disposition rejoués à 1366 x 700 et 1600 x 900.
- À inscrire dans `catalogue.js` : `facturation/test-facture-selection-2412.js` (environ 4 min).
