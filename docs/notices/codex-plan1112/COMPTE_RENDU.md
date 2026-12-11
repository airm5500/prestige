# Plan du 11/12 : compte rendu

Branche `PRES-/plan11122026-1f12f9` (depuis `161bbc760`), poussée, non fusionnée. Essais sur domain8 (HTTP 15090,
base `laborex_audit`, copie locale). Migration `V8.5.4` (droit `P_CEC_TDB_COMMANDE`).

## Point 3 : Classification ABC, « Si appliqué : 346 montent, 368 descendent »

**Ce que cela veut dire.** C'est un aperçu du bouton « Appliquer aux fiches ». Pour chaque produit de la liste, la
classe calculée sur la période choisie est comparée à la classe enregistrée aujourd'hui sur sa fiche :
- « 346 montent » : 346 produits passeraient dans une meilleure classe (C vers B, C vers A, B vers A), parce qu'ils
  pèsent davantage dans les ventes de la période ;
- « 368 descendent » : 368 produits passeraient dans une classe plus basse (A vers B, A vers C, B vers C).
Les produits qui garderaient leur classe et ceux qui n'en ont pas encore ne sont pas comptés. Rien n'est modifié tant
qu'on ne clique pas sur « Appliquer aux fiches ».

**Nouveau libellé** : « Si appliqué aux fiches : ↑ 346 en classe supérieure, ↓ 368 en classe inférieure », avec une
infobulle qui donne aussi le nombre de classes inchangées et de premières classes. Défaut préexistant corrigé au
passage : à 1280 et 1366 px, le résumé recouvrait « Créer suggestion » et « Créer inventaire » ; il passe à la ligne.

| Exigence | Test | Résultat |
|---|---|---|
| Rapprochement : compteur = infobulle = serveur = classes en base comparées au calcul | `reappro/test-libelle-si-applique-1112.js` | ancien code 19/31, nouveau 31/31 |
| Cohérence : montent + descendent + inchangés + nouveaux = produits classés | même test | inclus |
| Ergonomie 1280×600, 1366×768, 1920×1080 : libellé non recouvert, boutons cliquables, molette, pages | même test | inclus |
| Non-régression | `reappro/test-evolution-classe-abc-0812.js` (libellé adapté) | vert |
| Bilan | aucune écriture en base | sans objet |

## Point 1 : onglet « Tableau de bord du chargé de commande » (Commandes en cours)

Même composant que le tableau de bord de l'accueil (personnalisation, actualisation, impression PDF, préférences
propres `tableau-bord-commande`). Tuiles : achats du jour, ruptures. Cartes : achats du jour par utilisateur, BL du
jour à contrôler, alertes (les neuf demandées), top 5 CA et quantités, achats par grossiste (mois ou quinzaine, au
choix), saisie des BL et délai de saisie des BL (jour, semaine ou mois, calculs d'Analyse des équipes), produits
retirés de la suggestion sous le seuil, contrôle des suggestions réserve / rayon (traité, à faire).

| Endroits où la donnée apparaît | Test de rapprochement (`commande/test-tableau-bord-commande-1112.js`) |
|---|---|
| Achats par utilisateur (saisie et date du BL) | = base ligne par ligne, total = tuile « Achats du jour » |
| Achats par grossiste (mois, quinzaine) | = base ligne par ligne, = « Voir plus » de l'accueil, total = somme |
| Saisie et délai des BL (jour, mois) | = menu Analyse des équipes (grossistes, tranches, délai moyen, BL mesurés) |
| Retirés sous le seuil | = liste « sous seuil, à décider » |
| Contrôle des suggestions | = liste des suggestions filtrée par contrôle (réserve, rayon) |
| BL à contrôler | = état de contrôle des achats « Non contrôlé » |
| Alertes, top 5 | = routes de l'accueil |

| Règles de calcul | Test de cohérence (`TableauBordCommandeCoherenceTest`, graine fixe, 5000 cas par règle) |
|---|---|
| Début de période : 1er du mois ; quinzaine 1er ou 16 ; jamais après le jour, même mois | `debutDePeriode` |
| Saisie des BL : BL = somme des jours, secondes = somme, jamais négatif, grossistes et tranches recopiés, aucune donnée de vente | `saisieDesBl` |

- Traces attendues (bilan) : préférences de l'accueil identiques avant / après, préférence de l'onglet remise, jeu
  d'essai (`ZZE2E-TDBC-*`) retiré, contrôles des suggestions remis, droit remis.
- Droits : sans `P_CEC_TDB_COMMANDE`, onglet absent et six routes en 403.
- Ergonomie de l'écran complet à 1280×600, 1366×768, 1920×1080 : onglet entier et cliquable, molette jusqu'à la
  dernière carte, aucune zone coupée ou recouverte, aucune carte qui déborde.
- Cas variés : trois utilisateurs dont un avec 18 BL, deux modes de date, mois et quinzaine, jour et mois pour les BL,
  retrait compté / ramené / antérieur à la dernière vente, réserve et rayon, droit donné et retiré.
- Résultats : ancien code 3/5 (onglet absent, arrêt) ; nouveau code **61/61** ; cohérence 2/2.

## Point 2 : menus Laboratoire produits et Gamme produits « en contrôle = affichage »

Réponse de l'utilisateur : « la page js qui gère l'affichage ». Les deux menus sont déclarés dans
`correctifs-affichage.js` (écrans collés au panneau central et style de Prestige), comme les autres menus. Avant :
absents de ces listes, l'écran s'ouvrait centré avec une bande vide de 20 px, son propre titre répété sous celui du
panneau central, et à 1280 × 600 la barre de pages sortait de l'écran (boutons de page non cliquables).

| Exigence | Test (`laboratoires/test-laboratoires-gammes-affichage-1112.js`) | Résultat |
|---|---|---|
| Déclaré, collé, sans second titre, style de Prestige | par le menu GESTION DU STOCK | ancien 15/23, nouveau 32/32 |
| Rapprochement : total de la liste = base | 19 lignes d'essai par écran (2 pages) | inclus |
| Ergonomie 1280×600, 1366×768, 1920×1080 : zones, boutons et barre de pages cliquables, molette, page suivante / précédente | idem | inclus |
| Bilan : laboratoires et gammes revenus à l'identique | empreinte des tables | inclus |
| Non-régression | `test-laboratoires-gammes-0912.js` | 76/76 (ancien et nouveau) |

## Point 4 : recherches du menu SERVICE CLIENT sans espace, « - », « * » ni « + » en tête

Réponse de l'utilisateur : « Toutes les recherches ». Règle commune `rechercheSansSigne` (`correctifs-affichage.js`) :
le début fautif est retiré à la frappe comme au collage, la requête d'une liste déroulante est nettoyée aussi ; les
signes restent permis après le premier caractère. Champs : vente VO / VNO et pré-vente (produit et recherche des
lignes), vente dépôt, vente en dépôt des extensions, proforma, analyse posologie, contre-indications (filtre, DCI et
article d'une règle), interactions (filtre), produits ratés (filtre et saisie d'une demande), historique ordonnancier
(filtre Produit). Effet de bord trouvé par le test
et corrigé : le filtre des lignes de la vente se rechargeait quand le champ restait vide après un signe retiré, ce qui
reprenait le focus pendant la frappe ; vide avant et vide après ne recharge plus rien (`VenteCtr`, `VenteEnDepotCtr`).

| Exigence | Test (`vente/test-recherche-sans-signe-en-tete-1112.js`) | Résultat |
|---|---|---|
| Frappe « ␣-*+MOT » → « MOT », collage, signes seuls → vide, « MOT -1 » gardé | chaque champ, par le vrai chemin | ancien : défaut reproduit partout (136/167 après l'extension) ; nouveau 167/167 |
| Aucune requête avec un signe en tête ; liste affichée = réponse du serveur pour « MOT » | listes déroulantes | inclus |
| Ergonomie : chaque champ visible et cliquable à 1280 × 600 | idem | inclus |
| Bilan : aucune vente, ligne, demande ni règle ; client et dépôt d'essai retirés | comptes avant / après | inclus |

## Contre-vérification Codex (points 1 et 3, `RETOUR_CODEX.md`)

Codex a relu en lecture seule : le lancement avec droit d'écriture (nécessaire pour rejouer les tests d'écran et
Maven) a été refusé par la garde de permissions de la session. Les tests ont été rejoués ici.

| # | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1a | Achats par utilisateur conformes | Relu | Aucune |
| 1b | Borne de fin « ≤ minuit du lendemain » : un BL clôturé à 00:00:00 pile le lendemain serait compté | Exact, même borne que « Voir plus » de l'accueil (préexistante) ; la changer seulement ici casserait le rapprochement | Suspecté, non corrigé, signalé |
| 1c–e | Saisie / délai des BL, sous seuil, contrôle, BL à contrôler conformes | Relu | Aucune |
| 2a | Six routes protégées (401 / 403) | Relu ; 403 prouvé par le test | Aucune |
| 2b | Le nouvel onglet montre des chiffres de vente (top 5 CA et quantités) | Demandé explicitement par l'utilisateur ; routes de l'accueil préexistantes | Faux positif |
| 2c | Noms d'opérateurs exposés | Opérateurs, pas de données de patients | Remarque |
| 3 | Refactor de `TableauBord.js` : rendu de l'accueil non vérifié | Tests de l'accueil rejoués : disposition 26/26, alertes 68/68, ticket monnaie 11/11 | Couvert |
| 4 | Point 3 juste, ergonomie à vérifier | `test-libelle-si-applique-1112.js` 31/31 aux trois tailles | Couvert |
| 5 | Règles de `CLAUDE.md` respectées | Relu | Aucune |
| 6a | Délai moyen jamais comparé ; inclusion de la quinzaine toujours vraie | Exact | Test corrigé : 63/63 |
| 6b | Remise en état incomplète (préférence existante supprimée, un seul rôle, suggestions comptées globalement) | Exact | Test corrigé : lignes du droit, préférence et suggestions remises à l'identique |
| — | Commentaire `V8.5.2` | Exact | Corrigé (V8.5.4) |

## Contre-vérification Codex (points 2 et 4, `RETOUR_CODEX_2.md`)

| # | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1 | Remplacement d'`afterRender` sans effet sur les champs non marqués | Relu ; non-régression laboratoires 76/76, vente et accueil verts | Aucune |
| 2 | Collage par menu ou dépôt : texte corrigé mais filtre des lignes non relancé (déclenché au `keyup`) ; `setValue` par programme non nettoyé | Déclenchement au clavier préexistant ; valeur posée par programme hors saisie | Remarque |
| 3 | Recherches oubliées : DCI des contre-indications, filtre Produit de l'historique ordonnancier, filtre Motif du journal des ventes en saisie, Client / Médecin de la vente | Confirmé pour les deux recherches de produit (test : échec sur le WAR sans marquage, vert après) ; Motif, Client et Médecin ne sont pas des recherches de produit (lecture de la session principale : « recherches de produit ») | DCI et historique corrigés ; les trois autres à confirmer par l'utilisateur |
| 4 | Filtre des lignes : état gardé sur le champ, cas d'une nouvelle vente | Au pire un rechargement de plus, comme avant la modification ; Retour arrière relance bien la liste complète | Remarque |
| 5 | Point 2 limité aux deux écrans | Relu | Aucune |
| 6 | Tests : « aucune recherche » sans objet pour les filtres ; collage simulé par `fill` ; boutons contrôlés parmi les visibles | Exact pour les filtres | Test renforcé (requête et paramètre surveillés, Entrée comme à l'écran) : 120/120 |

## Extension du point 4 (accord de l'utilisateur du 11/12 : « oui pour les trois recherches »)

Champs ajoutés (`rechercheSansSigne: true`) :
- filtre Motif du journal des ventes en saisie (`#jsvMotif`) ;
- recherche Client : champ de la vente et de la proforma (`clientSearchTextField`), grilles des clients assurés
  (`queryClientAssurance`, vente, dépôt, proforma), fenêtres du client comptant (`queryClientLambda`, vente, dépôt,
  proforma, ventes terminées), ayants droit (`queryClientAyantDroit`, vente et dépôt), parcours ordonnance (vente et
  dépôt, `rechercheClient`) ;
- recherche Médecin : parcours ordonnance (vente et dépôt, `rechercheMedecin`), fenêtre de choix (`queryMedecin`,
  vente et dépôt).

Test : `vente/test-recherche-sans-signe-en-tete-1112.js`, mot d'essai sans correspondance (« ZZQX ») pour les
clients et médecins, aucun nom lu. Ancien code 136/167 (les nouveaux champs laissent passer les signes), nouveau
167/167. Non-régression : parcours ordonnance 18/18, journal des ventes en saisie 22/22, recherche client sans tiers
payant 5/5, fenêtres client du dépôt 6/6.

### Contre-vérification Codex (`RETOUR_CODEX_3.md`)

| # | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1 | Champs listés bien marqués | Relu | Aucune |
| 2 | Oubliés : client comptant (vente, dépôt, proforma), parcours ordonnance et médecin du dépôt, ayants droit | Confirmé (absence du marquage) ; ajout aussi des ventes terminées | Marqués ; client comptant de la vente et parcours du dépôt ajoutés au test (échec sur l'ancien code, vert après) |
| 3 | « +225 … » devient « 225 … » : perte possible d'un résultat | Faux positif : le serveur ne compare déjà que les chiffres d'une saisie numérique (`RechercheClient.chiffres` retire le « + ») ; un nom ne commence pas par « + » | Aucune |
| 4 | Motif commençant par « - » transformé | Accord explicite de l'utilisateur ; motifs générés par le serveur | Aucune |
| 5 | Collage simulé par `fill` ; ouverture des fenêtres par le contrôleur (même appel que `retours/test-point4-ordonnance.js`) ; Entrée non jouée sur le champ client de la vente | Exact : Entrée y lance la recherche avec la valeur déjà nettoyée, puis vide le champ | Remarque |
| 6 | Signes seuls : `every` vrai sans requête | Voulu : une recherche temporisée peut ne rien envoyer ; l'important est qu'aucune ne parte avec un signe | Remarque |

## Non-régression (domain8, chaque échec rejoué seul sur l'ancien et le nouveau code)

| Test | Ancien (161bbc760) | Nouveau | Conclusion |
|---|---|---|---|
| `laboratoires/test-laboratoires-gammes-0912.js` | 76/76 | 76/76 | Vert (un échec en campagne ne se reproduit pas seul) |
| Accueil : disposition, alertes, ticket monnaie | — | 26/26, 68/68, 11/11 | Vert |
| `journal/test-scan-qr-publicitaire.js` | 4/9 | 4/9 | Préexistant : après la vente, les écrans suivants ne s'ouvrent plus et une vente d'essai reste (retirée à la main par la route de l'écran) |
| `reappro/test-evolution-classe-abc-0812.js` | 24/28 | 25/28 | Préexistant : le reclassement automatique du jour (02:30) a écrit un historique pour les produits du test, qui suppose qu'il n'y en a pas |

## Suites (hors de ce plan)
- Grille ABC : titres de colonne coupés (« Classe », « Famille », « Rayon », « Stock total ») et bouton « Paramétrer
  les classes » coupé à 1280 px (préexistant).
- `test-scan-qr-publicitaire.js` et `test-evolution-classe-abc-0812.js` à remettre d'aplomb (préexistants, ci-dessus).

## Point 1 repris : tableau de bord du chargé de commande en sous-menu (retour de l'utilisateur du 11/12)

« Je ne l'ai pas demandé en onglet mais en sous menu de gestion des commandes. » Branche `PRES-/plan1112-tdb-sous-menu`,
tirée de `integration/recette-2026-10-29` (5b0354009).

- Sous-menu « Tableau de bord commande » de GESTION DES COMMANDES (V8.5.6) : même écran (`tableaubordcommande`), même
  droit (`P_CEC_TDB_COMMANDE`, V8.5.4) ; libellé de 24 caractères (règle des 25), nom complet dans l'aide au survol.
- Onglet retiré de « Commandes en cours » (7 onglets), indicateur `tdbCommande` retiré de `v1/pharma/droits`.
- Déclaration : `correctifs-affichage.js` (dessin propre), `metro-icones.js` (icône), `app.js` (vue chargée).
- Défaut trouvé en route et corrigé avant tout envoi : l'aide au survol dépassait `str_VALUE` (varchar(100)), la
  migration échouait et bloquait les suivantes. Le test vérifie maintenant que V8.5.6 est passée et qu'aucune
  migration n'est en échec. Autre piège : un build sans `clean` gardait l'ancien `V8.5.3__droit…` (renommé V8.5.4)
  dans le WAR, et Flyway refusait deux V8.5.3 ; les WAR de la session principale n'étaient pas touchés.

| Test | Ancien code | Nouveau code |
|---|---|---|
| `commande/test-tableau-bord-commande-1112.js` (sous-menu par le volet, avec et sans droit, ergonomie aux trois tailles, rapprochements) | 3/5 (sous-menu absent) | 68/68 |
| `retours/test-commandes-onglets.js` (7 onglets) | 14/15 (8 onglets) | 15/15 |
| `retours/test-retours-0910-cec.js`, `test-risque-rupture.js` (adaptés : plus d'onglet) | — | 19/19, 17/17 |
| `retours/test-suivi-equivalence.js` | — | 10/13 : les trois échecs viennent des données de la copie (0 groupe d'équivalence sur la période), route non touchée |
| `retours/test-libelles-menus.js` | — | 6/8 : libellés trop longs d'autres menus (Synchronisations des terminaux, Ventes en cours de saisie…, Journal des ventes en saisie), préexistant |

### Contre-vérification Codex (`RETOUR_CODEX_4.md`)

| # | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1 | Trois tests attendent encore l'onglet avec le droit | Confirmé | Adaptés, au vert |
| 2 | Longueurs et ordre de V8.5.6 corrects | Relu | Aucune |
| 3 | Un compte avec le droit sans « Commande en cours » voit désormais le tableau dans le volet | Voulu : c'est la demande (sous-menu, même droit) | Remarque |
| 4 | Écran indépendant du conteneur | Relu ; test aux trois tailles au vert | Aucune |
| 5 | Plus de référence à l'onglet | Relu | Aucune |
| 6 | Réouverture : erreur de clic avalée | Confirmé | Corrigé : nouvel écran exigé |
| 7 | Sans le droit : volet ouvert non vérifié | Confirmé | Ajouté : volet ouvert au clic sans l'entrée |


## Bulle du tableau de bord sur l'accueil (demande du 11/12, proposition 2)

- Ce qui est fait : sur l'accueil du Metro, une bulle blanche grossit et rétrécit en continu (agrandie et immobile au
  survol). Elle montre le chiffre du jour du tableau auquel l'utilisateur a droit (pharmacien et administrateurs : CA du
  jour, « Tableau de bord » ; chargé de commande : achats du jour TTC, « Tableau de bord commande »), avec une pastille
  rouge pour le nombre d'alertes actives, et ouvre ce tableau au clic. Elle va dans la marge gauche libre ; s'il n'y en
  a pas, elle devient une pilule dans l'en-tête, à côté du titre, et ne recouvre jamais une tuile. Elle est cachée dans
  un menu ou pendant une recherche, et absente sans aucun des deux tableaux.
- Les chiffres viennent du tableau lui-même (`TableauBord.resumeBulle`) : mêmes préférences, mêmes routes, mêmes
  alertes décochées. Si la carte « Alertes » est retirée, il n'y a pas de pastille.
- Où la donnée apparaît, et rapprochement (`retours/test-bulle-tableau-bord-1112.js`) :
  - chiffre de la bulle = tuile CA du jour ou Achats du jour du tableau ouvert par le clic ;
  - pastille = lignes non nulles de la carte « Alertes » du tableau ouvert.
- Cohérence : le compte des alertes reprend les règles de `dessinerAlertes`, qui sont vérifiées par le rapprochement.
  Cas variés :
  - deux tableaux ;
  - alerte décochée ;
  - carte retirée ;
  - aucune alerte (pas de pastille).
- Bilan : la bulle ne fait que lire. Les préférences du compte du test sont inchangées, et les comptes d'essai et leurs
  préférences sont retirés.
- Ergonomie à 1280x600, 1366x768 et 1920x1080 :
  - bulle visible et entière ;
  - aucune tuile recouverte ;
  - c'est la bulle qui reçoit le clic ;
  - animation mesurée (échelle de 1 à 1,12) ;
  - survol ;
  - retour à l'accueil par Échap ;
  - trois profils (accueil, Commande/Stock, Vendeur sans bulle).
- Résultats :
  - avant, 3/4 : aucune bulle ;
  - après, 33/33 ;
  - test-metro-groupes 28/29 : l'échec préexiste (icônes de six sous-menus d'autres sessions).
- Codex 5 : voir `RETOUR_CODEX_5.md`. Le point 1 est confirmé, prouvé par un test, puis corrigé. Le point 3 reste
  suspecté (non reproduit). Les autres sont des remarques.


## Cloche : mêmes notifications sur tous les postes (question du 11/12)

- Cas prouvés par `retours/test-cloche-postes-1112.js` puis corrigés :
  - **Poste lent** : le premier passage de la cloche arrivait avant le menu et oubliait les catégories facultatives
    (campagnes…) jusqu'au passage suivant (60 s). La cloche attend maintenant le menu, 15 s au plus, au démarrage
    comme au clic.
  - **Page restée ouverte depuis la veille, ou poste à la date fausse** : la liste des avoirs du panneau prenait la
    date du poste, figée au chargement de la page. Elle prend maintenant la période du serveur, renvoyée avec les
    compteurs. Un clic avant la première réponse lit d'abord cette période.
  - **Ventes en avoir annulées** : elles étaient comptées par la cloche, mais pas listées. Elles sont maintenant
    exclues du compteur, comme dans la liste et l'alerte du tableau de bord.
- Où la donnée apparaît :
  - chiffre de la cloche ;
  - liste du panneau ;
  - réponse `compteurs`.
- Rapprochement :
  - mêmes catégories et même total exact d'un poste à l'autre ;
  - chiffre des avoirs = total de la liste ;
  - période du panneau = période du serveur.
- Cas variés :
  - poste normal ;
  - menu servi 5 s plus tard ;
  - premier appel coupé ;
  - horloge de la veille ;
  - 40 jours de retard ;
  - clic avant la première réponse ;
  - vente annulée.
- Bilan : préférences de la cloche inchangées, vente d'essai ZZE2E retirée.
- Résultats :
  - ancien code 4/7, puis cas A et E en échec ;
  - nouveau code 10/10 ;
  - non-régression :
    - test-cloche 18/18 ;
    - test-frequence-panier-cloche 11/11 ;
    - test-lot-i 18/18 ;
    - test-reserve-voir-suggestions-ecran 15/15 ;
    - test-reserve-voir-suggestions-droits 108/108 ;
    - test-campagnes 27/27 ;
    - bulle 33/33.
- Non prouvé par un test, donc non corrigé :
  - ancienne version de la page gardée en cache après un déploiement ;
  - menu arrivé après 15 s ;
  - enregistrement de « Choisir les notifications » sans menu (préexistant).
- Codex 6 : voir `RETOUR_CODEX_6.md`.

- Codex 7 (contre-vérification de b2b3f3506) : `RETOUR_CODEX_7.md`.
  - Un défaut, introduit par la correction de la cloche, a été prouvé puis corrigé : quand les compteurs ne répondaient
    pas, le panneau s'ouvrait 30 s plus tard. Il s'ouvre maintenant en 3 s au plus.
  - Le test a été renforcé et l'oracle du test de performance aligné.
  - Les autres points sont des remarques ou existaient déjà.
  - Résultat final : test-cloche-postes-1112 11/11.
