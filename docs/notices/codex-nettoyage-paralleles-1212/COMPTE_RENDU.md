# Nettoyage des tests d'écran en parallèle : compte rendu (12/12/2026)

Branche `PRES-/nettoyage-tests-paralleles-1212`, partie de `integration/recette-2026-10-29` (e20faf362).

## Défaut

`src/test/e2e/audits/commun.js` → `ventesDuTest()` retenait aussi :

- `p.dt_CREATED >= DEBUT AND p.lg_USER_ID = compte de test`.

Deux tests lancés en même temps sur deux domaines qui partagent la même base supprimaient donc les ventes l'un de
l'autre. 24 autres tests suivaient la même règle (date + compte), plus `prix-reference/commun.js`,
`audits/test-ecran-recette-date-vente.js` et `retours/test-combo-recherche-apres-retour.js`.

Le défaut a été reproduit en vrai pendant la campagne. Quand `test-ecran-recette-date-vente.js` tourne dans son
ancienne version (18:36:27), son nettoyage ramasse aussi la vente en attente `d9ce6256…`. Il s'agit d'une vente
assurance du compte e2e, créée à 18:36:40 par une autre session. Résultat :

- ses lignes sont effacées et ses liens remis à NULL ;
- le nettoyage s'arrête ensuite sur la clé étrangère du tiers payant, ce qui laisse 3 ventes et un stock forcé.

J'ai retiré mes 3 ventes et rendu au produit `1412482793124255062` son dernier stock tracé (97). La vente
`d9ce6256…` n'est pas à moi : je l'ai laissée en place.

## Correction

- `outils/ventes-creees.js` (nouveau) relève les ventes créées par l'exécution. Il écoute les réponses aux demandes
  autres que GET vers `/api/v1/`, sur chaque contexte ouvert par `ENV_E2E.lancer`. Les identifiants déjà présents
  dans la demande ne comptent pas, ni les réponses qui citent plus de 3 ventes. `filtreSql()` y ajoute les copies
  liées (lg_PARENT_ID, lg_PREENGISTREMENT_ANNULE_ID), sur deux générations.
- `outils/poste.js` → `lancer` suit chaque contexte ; la fermeture attend les relevés encore en cours.
- `audits/commun.js` :
  - `ventesDuTest()` ne retient plus que les ventes notées, leurs copies, et les ventes des clients et tiers payants
    créés par le test (`etat.clients`, `etat.tiersPayants`) ;
  - plus de critère date + compte, plus de `LIKE ZZAUDIT` ;
  - un client ou tiers payant n'est retiré que si aucune autre vente ne l'utilise ;
  - la caisse manuelle, les notifications et le journal excluent les traces des ventes d'autrui créées depuis le
    début du test (table `za_e`).
- `audits/nettoyer.js` : reprise manuelle ; `AUDIT_COMPTE=1` garde l'ancien balayage, à n'utiliser que quand rien
  d'autre ne tourne.
- 24 tests reçoivent le filtre `AND VENTES_CREEES.filtreSql()`. Trois autres sont repris à la main :
  `prix-reference/commun.js`, `audits/test-ecran-recette-date-vente.js` et
  `retours/test-combo-recherche-apres-retour.js` (ce dernier après l'avis de Codex).

## Tests

| Test | Ancien code | Nouveau code |
|---|---|---|
| `outils/test-nettoyage-paralleles-1212.js` (rapprochement + bilan avant / après, deux exécutions A et B simulées sur domain7) | 7/9 : FAIL « ventes de B intactes », FAIL « aucune autre vente touchée » | 9/9 |
| `outils/test-ventes-creees-coherence.js` (cohérence, 5 000 réponses aléatoires, graine 20261212) | — | 10005/10005 |
| `audits/repro-vente-comptant.js` | — | 17/17 |
| `audits/repro-vente-assurance.js` | — | 17/17 |
| `ligne-comptant/test-attente-reprise.js` | — | 9/9 |
| `retours/test-annulation-vente-double.js` | — | 11/11 |
| `points-28-10/test-vente-modifiee-sans-changement.js` | — | 13/13 (12/13 au premier passage, le motif manquait ; vert au rejeu) |
| `vente/test-client-credit-course.js` | — | 16/16 |
| `audits/test-ecran-recette-date-vente.js` | 6/7, même échec | 6/7 : `ventemanager #dtStart` absent, **préexistant** |
| `retours/test-combo-recherche-apres-retour.js` | — | 13/13 |

Les tests ont tourné un par un sur domain7 (WAR d'intégration e20faf362), seulement en l'absence de verrou sur
domain8 et domain10.

Le premier passage du test parallèle a échoué sur un délai de connexion (`waitForURL` à 40 s). Le domaine venait
d'être redémarré et la base était chargée. Le rejeu passe à 9/9.

Endroits où la donnée apparaît, et ce que le test parallèle vérifie (rapprochement et bilan) :

- liste des ventes notées : rien de moins pour A (ventes, copie d'annulation, lignes, mouvements à 0) ;
- empreinte des ventes de B en base (statut, montant, produits × quantités) : identique avant et après le nettoyage
  de A ;
- autres ventes du compte : intactes ;
- contrôle interne de fin : `ko 0` pour A et pour B ;
- bilan final : 0|0|0|0.

Cas variés couverts :

- vente en attente notée par l'écran et vente créée par l'API brute ;
- quantités 1, 2 et 3 ; une vente à deux produits ;
- vente clôturée puis annulée (copie retrouvée par lien) ;
- B démarre 1,5 s après A ;
- ventes antérieures du même compte.

## Contre-vérification Codex (`RETOUR_CODEX.md`)

| Point de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|
| 1. « Rien de moins » partiel : contrepassation, chemins JSP, imports, `chromium.launch` direct ; AUDIT_VENTES non lu | Contrepassation retrouvée par lien. Aucun test qui passe par les autres chemins n'utilise ces nettoyages. AUDIT_VENTES est bien lu par `commun.js` (faux positif). Un relevé tardif reste possible. | Le test parallèle couvre la copie d'annulation | Aucune ; risque documenté |
| 2. Copie rendue par `modifier-vente-terme` ; réponses POST qui listent 1 à 3 ventes | Risque résiduel faible | — | Documenté |
| 3. Ventes insérées en SQL sur des clients ZZAUDIT | Seul `vente/test-journal-saisie-nettoyage-2911.js` en insère, et il les retire par identifiant | — | `nettoyer.js` pousse tous les ZZAUDIT dans etat |
| 4. `IFNULL(reg,'')` : une chaîne vide peut correspondre à n'importe quelle trace | Confirmé | Relu en base | `reg` laissé NULL. Coût : za_e ≈ 62 ms, clientsLibres ≈ 72 ms, tiersPayantsLibres ≈ 48 ms |
| 5. Remplacements mécaniques | Confirmés, `node --check` passe sur tous | — | — |
| 6. `test-combo-recherche-apres-retour` supprimait par compte et date | Confirmé | 13/13 | Filtre ajouté |

## Risques résiduels et suites (non traités ici)

- D'autres nettoyages restent par compte et date :
  - journal et notifications : `mobile/test-demande71-2111.js`, `audits/test-ecran-recette-date-vente.js:69` ;
  - notifications : `achats/test-reglements-fournisseurs-1911.js` ;
  - caisse : `audits/test-ecran-gestion-caisse.js:41` ;
  - commandes : `retours/test-reception-etiquettes.js:28`, `commande/test-effet-ajout-commande-0612.js:167`.
- Des contrôles comptent les « autres ventes » du compte et peuvent échouer à tort quand un autre test tourne :
  `ligne-comptant/test-non-regression-cloture:97`, `support/test-sonde-gels-1012:370`,
  `validateur/test-rudes-vente:268`, `vente/test-mises-en-page-montant-recu:81`.
- `audits/test-ecran-recette-date-vente.js` : l'échec `#dtStart` est préexistant. Son ancien nettoyage oubliait aussi
  `t_preenregistrement_compte_client_tiers_payent`, ce qui l'arrêtait avant la remise du stock. Ce cas n'arrive plus
  avec le nouveau filtre, qui ne retient plus de vente assurance d'autrui.
- Tant que la branche n'est pas déployée partout, un domaine sur l'ancien code peut encore effacer les ventes d'un
  autre.
