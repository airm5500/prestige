# Contre-vérification Codex : plan du 08/12, point 3 (pointages, retards, rapport par employé, classement)

Tu contre-vérifies **en lecture seule** : aucun test lancé, aucune écriture en base ni dans le dépôt, aucun commit,
n'ouvre pas `D:\CONF`. Réponds en français ; ta réponse finale est le contenu de `RETOUR_CODEX.md` (ce dossier).

Changements : commit(s) de la branche `PRES-/plan0812-point3-pointages-retards` depuis `d791dc7ab`
(`git diff d791dc7ab..HEAD`).

## Besoin validé par l'utilisateur
- « Comment sait-on qu'un employé est en retard ? Rapport mensuel ou périodique d'un employé ; suivre les taux de retard. »
- Le planning n'est pas toujours saisi ; tolérance commune à tous (`KEY_RH_TOLERANCE_RETARD`).
- Sans planning saisi pour le jour, le retard se mesure sur **l'horaire habituel de l'employé** (par jour de la
  semaine). Le planning du jour, s'il existe, prime.
- Rapport périodique par employé + classement de tous les employés.

## Ce qui a changé
- Flyway `V8.4.5__rh_horaire_habituel.sql` : table `t_horaire_habituel` (employé, jour 1-7, début, fin, pause).
- `RhServiceImpl` : horaires lus dans la liste des employés, contrôlés (`RegleRh.controlerHoraires`) et remplacés à
  l'enregistrement de la fiche.
- `RhPointageServiceImpl.presences` : horaire habituel en repli (seulement si l'employé a pointé ce jour-là ; aussi
  pour le rattachement des gardes de nuit de la veille) ; `sourcePrevu` ; `tableau` : jours contrôlés, classement.
- `rh/ClassementRetards` : taux = retards / jours contrôlés, retard moyen, rang (ex aequo), ordre.
- `RhRessource` : `GET presences` (un employé), `GET rapport/pdf`, Excel et PDF du tableau triés et enrichis.
- `rh_tableau.jrxml` (colonnes Rang, Taux), nouveau `rh_rapport_employe.jrxml`.
- `RhManager.js` : cadre « Horaire habituel » dans la fiche employé ; colonnes Rang / Taux / Retard moyen ; fenêtre
  « Rapport de l'employé » (bouton, double-clic) avec Excel et Imprimer.
- Tests : `ClassementRetardsCoherenceTest`, `src/test/e2e/plan0812/test-pointages-retards-0812.js`.

## Questions (pour chaque point : fichier et ligne, introduit ou préexistant, gravité, test qui le prouverait)
1. Calculs : taux, jours contrôlés, retard moyen, rang et ex aequo, gardes de nuit sur horaire habituel, tolérance,
   jours fériés / repos, employé sans horaire, cohérence tableau ↔ rapport ↔ Excel ↔ PDF.
2. Régressions : présence du jour, tableau, Excel / PDF existants, enregistrement d'une fiche sans horaires
   (anciens clients qui n'envoient pas `horaires`), absences non justifiées (un jour habituel sans pointage ne doit
   pas devenir une absence).
3. Données : écriture relue, suppression/remplacement des horaires, transaction, employé supprimé.
4. Sécurité : routes protégées, paramètres, données exposées.
5. Ergonomie de la fiche (taille, saisie des heures) et de la fenêtre de rapport.
6. Les tests prouvent-ils ce qu'ils annoncent ?
7. Toute autre erreur : règles de `CLAUDE.md`.

Retour : liste numérotée ; chaque point classé confirmé, suspecté ou remarque.
