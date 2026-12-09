# Plan du 08/12, point 3 : pointages, retards, rapport par employé ; pointage mobile par appareil

Branche `PRES-/plan0812-point3-pointages-retards` (non fusionnée). Deux relectures Codex : `RETOUR_CODEX_1.md`, `RETOUR_CODEX.md`.

## Ce qui est livré

### Pointages, retards et rapport par employé
- **Horaire habituel par employé.** Dans la fiche de l'employé, cadre « Horaire habituel » : début, fin et pause, du lundi au dimanche.
  - Quand aucun planning n'est saisi pour un jour, le retard se mesure sur cet horaire.
  - Le planning du jour, s'il existe, prime.
  - La tolérance reste commune à tous (`KEY_RH_TOLERANCE_RETARD`).
- **Horaire versionné** (migration V8.4.5).
  - La première saisie vaut pour le passé.
  - Une modification vaut à partir du jour où elle est enregistrée : les rapports passés ne changent pas.
  - Deux saisies le même jour : la dernière remplace l'autre.
  - **Règle choisie par défaut, à valider par l'utilisateur.**
- **Tableau RH.** Colonnes Rang, Jours contrôlés, Taux de retard et Retard moyen.
  - Les employés sont classés du plus en retard au moins en retard.
  - Taux = retards ÷ jours contrôlés.
  - Les ex aequo partagent le rang.
  - Un employé sans jour contrôlé n'a pas de taux et vient en dernier.
- **Rapport de l'employé** : bouton ou double-clic sur une ligne.
  - Il contient une synthèse (dont le rang), puis le détail de chaque jour.
  - Il s'exporte en Excel et s'imprime en PDF (modèle `rh_rapport_employe`).
  - La période est celle du tableau chargé.

### Pointage mobile
- L'autorisation porte sur l'**appareil**.
  - Un terminal commun déjà autorisé (le Sunmi P3) accepte directement chaque nouveau compte qui s'y connecte.
  - Un téléphone personnel reste à autoriser.
  - « Autoriser », « Retirer » et « Réactiver » s'appliquent à tous les comptes de l'appareil.
- Colonne **Adresse IP** juste après « Appareil ».

## Où la donnée apparaît, et le test qui rapproche
| Donnée | Endroits | Test |
|---|---|---|
| Retard du jour, prévu (habituel ou planning) | Onglet Présences, détail du rapport, Excel du rapport, PDF du rapport, base | `plan0812/test-pointages-retards-0812.js` |
| Retards, minutes, taux, retard moyen, rang | Tableau, Excel du tableau, PDF du tableau, synthèse du rapport, PDF du rapport | idem (ligne par ligne, même ordre) |
| Somme des retards du détail | = minutes du tableau, nombre de jours en retard = retards | idem |
| Horaire habituel | Fiche (saisie, relecture), `t_horaire_habituel` | idem |
| Statut de l'appareil, adresse IP | Grille « Pointage mobile », `t_mobile_terminal`, réponse `moi` du téléphone | `plan0812/test-pointage-mobile-appareil-0812.js` |

## Règles de calcul, et le test de cohérence qui les vérifie
`ClassementRetardsCoherenceTest` (9 tests, graine fixe 20261209) :
- Taux de retard : sur 3000 tirages, taux = retards ÷ contrôlés, à une décimale ; retard moyen = minutes ÷ retards, à la minute près ; le rang respecte l'ordre ; ex aequo.
- Horaire de référence : le planning prime, l'horaire habituel ne sert que si l'employé a pointé.
- Versions : la version en vigueur un jour donné, sur des tirages au hasard ; date d'effet des versions.
- Garde de nuit : la garde ne compte comme commencée que si l'employé a pointé la veille au soir une entrée, ou un pointage sans sens, dans les 4 h qui précèdent la garde. Une simple sortie ne suffit pas.
- Retard sur l'horaire habituel : tolérance 0, 1 et 5.
- Contrôle de la saisie : jours 1 à 7, aucun doublon, aucun jour incomplet.

`MobileAppareilCoherenceTest` (2 tests) : statut hérité (ACTIF, sinon REVOQUE, sinon EN_ATTENTE).

Non-régression unitaire : AnalysePresenceTest 5/5, RegleRhTest 4/4.

## Traces attendues (bilan avant / après)
- **Enregistrement de l'horaire** : +6 lignes, une ligne de version et 5 jours. Aucune autre table ne change.
- **Fin du test des retards** : horaires, employés, planning, pointages et absences reviennent à leur état de départ. La tolérance est restaurée.
- **Test du pointage mobile** :
  - les lignes du terminal changent de statut ensemble ;
  - les téléphones des autres comptes ne changent pas ;
  - à la fin, les comptes, employés et terminaux d'essai sont retirés.

## Cas variés couverts
- **Employés A à G :**
  - A : horaire saisi par la fiche ;
  - B : le planning prime sur l'horaire ;
  - C : 0 % de retard ;
  - D : ni planning ni horaire, donc aucun taux ;
  - E : garde de nuit non faite ;
  - F : garde de nuit faite ;
  - G : simple sortie la veille au soir.
- **Situations des jours :** retard sous la tolérance, samedi sans horaire, vendredi sans pointage.
- **Paramètres et périodes :** tolérance 0, 1 et 5 ; modification d'horaire après 30 jours ; dates changées sans recharger ; réponse tardive.
- **Écrans :** 1280×600, 1366×768 et 1920×1080.
- **Pointage mobile :** 3 comptes sur un même terminal, plus un téléphone personnel ; autorisation, retrait (le jeton est refusé), réactivation.

## Preuve de l'échec sur l'ancien code (domain9, laborex_v1_db)
- Code d'origine `d791dc7ab` : le test du pointage par appareil échoue. Il manque la colonne IP, et les comptes 2 et 3 restent « en attente ».
- Version `57c8917e5` (avant la correction du point 1 de Codex) : le cas G échoue, 52/53. Avec le code actuel : 53/53.

## Résultats sur le nouveau code
- Test des retards : 52/52 sur domain2 (base capitale) et 53/53 sur domain9 (base laborex_v1_db, avec le cas G).
- Test du pointage mobile : 21/21 sur domain2 (capitale). Sur domain9 : 11/12, à cause d'un défaut du test lui-même, qui renvoyait le magasin de données. Le test est corrigé ; nouveau passage sur domain9 : 21/21.
- Non-régression RH et mobile (16 tests d'écran) : aucune régression. Trois échecs sont expliqués :
  - `retours/test-rh.js` : le test attend une ligne « admin » écrite en dur, alors qu'il se connecte avec le compte d'essai. Sur capitale, la ligne en cours est `e2e|true`, ce qui est correct. Sur domain9 (laborex_v1_db), le test passe.
  - `support/test-dossier-pdf-demarrage.js` : le port d'administration 4848 était fixé. Relancé avec le port de domain9, il passe.
  - `ergonomie/test-confirmation-couleur-0911.js`, écran Extranets : échoue de la même façon sur l'ancien code. Défaut préexistant, hors du point 3.

## Contre-vérification Codex : avis, reconfirmation, test, correction
### Première relecture
| # | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1 | Une garde de nuit habituelle absorbe l'entrée du lendemain | Confirmée | E et F (e2e), `gardeHabituelleCommencee` | Rattachement seulement si la garde a commencé |
| 2 | La modification de l'horaire réécrit les rapports passés | Confirmée | Modification après 30 jours : semaine passée inchangée | Versions datées |
| 3 | Synthèse et détail sur des périodes différentes | Confirmée | Dates changées sans recharger | Période du tableau chargé |
| 4 | Une réponse tardive remplit la fenêtre d'un autre employé | Confirmée | Réponse retardée de 3,5 s | Réponse ignorée si la demande a changé |
| 12 | Données d'essai insérées hors du `try` | Confirmée | Nettoyage | Déplacées dans le `try` |
| 5, 7, 10 | Employés sans activité absents du tableau (préexistant) ; jours fériés non gérés ; indicateurs différents selon les éditions | Remarques | — | Non corrigé (pas de défaut prouvé) |
| 6, 8, 9, 11, 13 | Remarques | — | — | — |

### Deuxième relecture
| # | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1 | Une simple sortie la veille fait croire que la garde a commencé | **Confirmée** : échec du cas G sur `57c8917e5` | G (e2e) et unitaire | Seule une entrée ou un pointage sans sens compte |
| 2 | Une ancienne forme de `t_horaire_habituel` ne recevrait pas `depuis` | **Écartée** : seule la base capitale a la table, déjà sous sa forme versionnée ; l'ancienne migration n'a jamais été livrée | Relecture de 6 bases | Aucune |
| 3 | Date de la JVM et date de MariaDB différentes | Remarque : ce mélange existe déjà dans le module (date de sortie) ; même machine, même fuseau | Non reproductible | Aucune |
| 4 | Le rapport suit le tableau | Correction vérifiée | — | — |
| 5 | L'identifiant d'appareil est déclaré par le téléphone | Remarque de conception : identifiant préexistant. Il faut toujours un compte valide, un employé actif, et les contrôles QR et GPS | — | **À signaler à l'utilisateur** |
| 6 | Statuts mêlés sur des données anciennes ; accès concurrents | Remarque : les actions RH s'appliquent désormais à tout l'appareil, donc des statuts mêlés ne viennent que de données antérieures | — | Aucune |
| 7, 8 | Effets de « Quitter » et de « Déconnecter tous » ; adresse IP derrière un proxy | Remarques | — | — |
| 9 | Paramètre de tolérance absent ou vide | Remarque sur le test : sur les bases d'essai, la tolérance existe | — | — |
| 10, 11, 12 | Couverture des tests | Remarques : preuves sur l'ancien code faites (ci-dessus) | — | — |
